import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { nativeImage } from 'electron'
import { SimilarPhotoGroup, SimilarPhotoItem } from '../../types'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

const PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif'])

// Calculate 64-bit difference hash (dHash) using Electron nativeImage
function computeDHash(imagePath: string): { hash: bigint | null; preview: string } {
  try {
    const img = nativeImage.createFromPath(imagePath)
    if (img.isEmpty()) return { hash: null, preview: '' }

    // Generate small thumbnail for UI
    const thumb = img.resize({ width: 140, height: 140, quality: 'good' })
    const preview = thumb.toDataURL()

    // Resize to 9x8 for dHash
    const small = img.resize({ width: 9, height: 8, quality: 'good' })
    const bitmap = small.toBitmap() // RGBA 4 bytes per pixel -> 9 * 8 * 4 = 288 bytes

    let hash = 0n
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const idx1 = (y * 9 + x) * 4
        const idx2 = (y * 9 + (x + 1)) * 4

        // Fast grayscale approximation: 0.299R + 0.587G + 0.114B
        const gray1 = bitmap[idx1] * 0.299 + bitmap[idx1 + 1] * 0.587 + bitmap[idx1 + 2] * 0.114
        const gray2 = bitmap[idx2] * 0.299 + bitmap[idx2 + 1] * 0.587 + bitmap[idx2 + 2] * 0.114

        hash = (hash << 1n) | (gray1 > gray2 ? 1n : 0n)
      }
    }

    return { hash, preview }
  } catch {
    return { hash: null, preview: '' }
  }
}

// Calculate Hamming distance between two 64-bit hashes
function hammingDistance(h1: bigint, h2: bigint): number {
  let diff = h1 ^ h2
  let count = 0
  while (diff > 0n) {
    if (diff & 1n) count++
    diff >>= 1n
  }
  return count
}

async function scanSimilarPhotosInternal(
  searchDir?: string,
  maxHammingDistance = 8
): Promise<SimilarPhotoGroup[]> {
  const targetDir = searchDir || path.join(os.homedir(), 'Pictures')
  logger.info('photos', `Запущен поиск похожих фото в ${targetDir} (дистанция Хэмминга: ${maxHammingDistance})...`)
  const photoFiles: Array<{ path: string; name: string; sizeBytes: number; lastModified: number }> = []


  // Recursive scan with depth limit 3
  const queue: Array<{ dir: string; depth: number }> = [{ dir: targetDir, depth: 0 }]
  while (queue.length > 0) {
    const { dir, depth } = queue.shift()!
    if (depth > 3) continue

    try {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue
        const fullPath = path.join(dir, entry.name)
        if (entry.isDirectory() && !entry.isSymbolicLink()) {
          queue.push({ dir: fullPath, depth: depth + 1 })
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase()
          if (PHOTO_EXTENSIONS.has(ext)) {
            try {
              const stats = await fs.stat(fullPath)
              if (stats.size > 10 * 1024) { // > 10KB
                photoFiles.push({
                  path: fullPath,
                  name: entry.name,
                  sizeBytes: stats.size,
                  lastModified: stats.mtimeMs
                })
              }
            } catch {
              // Ignore
            }
          }
        }
      }
    } catch {
      // Ignore unreadable dirs
    }
  }

  // Calculate hashes
  const hashedPhotos: Array<{
    photo: { path: string; name: string; sizeBytes: number; lastModified: number }
    hash: bigint
    preview: string
  }> = []

  for (const p of photoFiles) {
    const { hash, preview } = computeDHash(p.path)
    if (hash !== null) {
      hashedPhotos.push({ photo: p, hash, preview })
    }
  }

  // Group similar photos
  const visited = new Set<number>()
  const groups: SimilarPhotoGroup[] = []

  for (let i = 0; i < hashedPhotos.length; i++) {
    if (visited.has(i)) continue
    const current = hashedPhotos[i]
    const cluster = [current]
    visited.add(i)

    let minDistance = 64

    for (let j = i + 1; j < hashedPhotos.length; j++) {
      if (visited.has(j)) continue
      const dist = hammingDistance(current.hash, hashedPhotos[j].hash)
      if (dist <= maxHammingDistance) {
        cluster.push(hashedPhotos[j])
        visited.add(j)
        if (dist < minDistance) minDistance = dist
      }
    }

    if (cluster.length > 1) {
      const similarity = Math.round((1 - (minDistance === 64 ? 0 : minDistance) / 64) * 100)
      const groupPhotos: SimilarPhotoItem[] = cluster.map((c, idx) => ({
        path: c.photo.path,
        name: c.photo.name,
        sizeBytes: c.photo.sizeBytes,
        lastModified: c.photo.lastModified,
        previewBase64: c.preview,
        dhash: c.hash.toString(16).padStart(16, '0'),
        selectedForDeletion: idx > 0 // Select all copies except the first/largest
      }))

      // Sort photos within group by size descending
      groupPhotos.sort((a, b) => b.sizeBytes - a.sizeBytes)
      // Keep best quality (largest), mark other copies for deletion
      groupPhotos.forEach((p, idx) => {
        p.selectedForDeletion = idx > 0
      })

      const totalSize = groupPhotos.reduce((acc, curr) => acc + curr.sizeBytes, 0)

      groups.push({
        id: `similar-group-${i}`,
        similarityPercent: similarity,
        totalSizeBytes: totalSize,
        photos: groupPhotos
      })
    }
  }

  groups.sort((a, b) => b.totalSizeBytes - a.totalSizeBytes)
  const totalSimilarSize = groups.reduce((acc, g) => acc + g.totalSizeBytes, 0)
  logger.success('photos', `Поиск похожих фото завершен: найдено ${groups.length} групп дубликатов, общий объем: ${(totalSimilarSize / (1024 * 1024)).toFixed(1)} МБ`)

  return groups
}

// Exported function with caching (5m TTL - heavy operation)
export async function scanSimilarPhotos(
  searchDir?: string,
  maxHammingDistance = 8
): Promise<SimilarPhotoGroup[]> {
  const key = CACHE_KEYS.SIMILAR_PHOTOS(searchDir)
  return withCache(key, () => scanSimilarPhotosInternal(searchDir, maxHammingDistance), CACHE_TTL.VERY_LONG)
}

