import * as fs from 'fs/promises'
import * as fsSync from 'fs'
import * as path from 'path'
import * as crypto from 'crypto'
import * as os from 'os'
import { DuplicateGroup } from '../../types'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'


const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  '.Trash',
  'Library',
  '.npm',
  '.cargo',
  '.cache',
  '.vscode',
  '.gemini',
  '.cursor'
])

async function getPrefixHash(filePath: string, bytesToRead = 8192): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = fsSync.createReadStream(filePath, { start: 0, end: bytesToRead - 1 })
    const hash = crypto.createHash('sha256')
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

async function getFullHash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = fsSync.createReadStream(filePath)
    const hash = crypto.createHash('sha256')
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

async function collectFiles(
  dir: string,
  minSizeBytes = 512 * 1024, // 512 KB
  maxDepth = 3,
  currentDepth = 0
): Promise<Array<{ path: string; name: string; size: number; mtime: number }>> {
  const files: Array<{ path: string; name: string; size: number; mtime: number }> = []
  if (currentDepth > maxDepth) return files

  try {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.isDirectory()) continue
      if (EXCLUDED_DIRS.has(entry.name)) continue

      const fullPath = path.join(dir, entry.name)
      try {
        if (entry.isDirectory() && !entry.isSymbolicLink()) {
          const subFiles = await collectFiles(fullPath, minSizeBytes, maxDepth, currentDepth + 1)
          files.push(...subFiles)
        } else if (entry.isFile()) {
          const stats = await fs.stat(fullPath)
          if (stats.size >= minSizeBytes) {
            files.push({
              path: fullPath,
              name: entry.name,
              size: stats.size,
              mtime: stats.mtimeMs
            })
          }
        }
      } catch {
        // Skip
      }
    }
  } catch {
    // Skip
  }

  return files
}

async function findDuplicateFilesInternal(
  searchDir?: string,
  minSizeBytes: number = 512 * 1024
): Promise<DuplicateGroup[]> {
  const targetDirName = searchDir && searchDir.trim().length > 0 ? searchDir : 'Downloads, Documents, Desktop'
  logger.info('duplicates', `Запущен поиск дубликатов в ${targetDirName} (мин. размер: ${(minSizeBytes / (1024 * 1024)).toFixed(1)} МБ)...`)
  const home = os.homedir()
  const files: Array<{ path: string; name: string; size: number; mtime: number }> = []

  if (searchDir && searchDir.trim().length > 0) {
    const res = await collectFiles(searchDir, minSizeBytes, 4, 0)
    files.push(...res)
  } else {
    // Default to Downloads and Documents
    const defaultFolders = ['Downloads', 'Documents', 'Desktop']
    for (const folder of defaultFolders) {
      const folderPath = path.join(home, folder)
      try {
        const stats = await fs.stat(folderPath)
        if (stats.isDirectory()) {
          const res = await collectFiles(folderPath, minSizeBytes, 3, 0)
          files.push(...res)
        }
      } catch {
        // Skip
      }
    }
  }

  // Step 2: Group by size
  const sizeMap = new Map<number, typeof files>()
  for (const file of files) {
    const existing = sizeMap.get(file.size) || []
    existing.push(file)
    sizeMap.set(file.size, existing)
  }

  // Filter candidates with same size
  const sizeCandidates: typeof files[] = []
  for (const group of sizeMap.values()) {
    if (group.length > 1) {
      sizeCandidates.push(group)
    }
  }

  // Step 3: Prefix hash (8KB)
  const prefixMap = new Map<string, typeof files>()
  for (const group of sizeCandidates) {
    for (const file of group) {
      try {
        const prefix = await getPrefixHash(file.path)
        const key = `${file.size}-${prefix}`
        const list = prefixMap.get(key) || []
        list.push(file)
        prefixMap.set(key, list)
      } catch {
        // Skip
      }
    }
  }

  // Filter candidates with matching prefix
  const prefixCandidates: typeof files[] = []
  for (const group of prefixMap.values()) {
    if (group.length > 1) {
      prefixCandidates.push(group)
    }
  }

  // Step 4: Full hash
  const fullHashMap = new Map<string, DuplicateGroup>()
  for (const group of prefixCandidates) {
    for (const file of group) {
      try {
        const fullHash = await getFullHash(file.path)
        if (!fullHashMap.has(fullHash)) {
          fullHashMap.set(fullHash, {
            hash: fullHash,
            sizeBytes: file.size,
            files: []
          })
        }
        fullHashMap.get(fullHash)!.files.push({
          path: file.path,
          name: file.name,
          lastModified: file.mtime
        })
      } catch {
        // Skip
      }
    }
  }

  const results = Array.from(fullHashMap.values()).filter((g) => g.files.length > 1)
  results.sort((a, b) => b.sizeBytes * (b.files.length - 1) - a.sizeBytes * (a.files.length - 1))

  const totalWasted = results.reduce((acc, g) => acc + g.sizeBytes * (g.files.length - 1), 0)
  logger.success('duplicates', `Поиск дубликатов завершен: найдено ${results.length} групп одинаковых файлов, потенциально свободно: ${(totalWasted / (1024 * 1024)).toFixed(1)} МБ`)

  return results
}

// Exported function with caching (5m TTL - heavy operation)
export async function findDuplicateFiles(
  searchDir?: string,
  minSizeBytes: number = 512 * 1024
): Promise<DuplicateGroup[]> {
  const key = CACHE_KEYS.DUPLICATES(searchDir, minSizeBytes)
  return withCache(key, () => findDuplicateFilesInternal(searchDir, minSizeBytes), CACHE_TTL.VERY_LONG)
}

