import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { LargeFileInfo } from '../../types'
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

// Internal implementation without caching
async function scanDirectoryRecursive(
  dir: string,
  minSizeBytes: number,
  maxDepth = 4,
  currentDepth = 0
): Promise<LargeFileInfo[]> {
  const results: LargeFileInfo[] = []
  if (currentDepth > maxDepth) return results

  try {
    const entries = await fs.readdir(dir, { withFileTypes: true })

    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.isDirectory()) continue
      if (EXCLUDED_DIRS.has(entry.name)) continue

      const fullPath = path.join(dir, entry.name)

      try {
        if (entry.isDirectory() && !entry.isSymbolicLink()) {
          const sub = await scanDirectoryRecursive(fullPath, minSizeBytes, maxDepth, currentDepth + 1)
          results.push(...sub)
        } else if (entry.isFile()) {
          const stats = await fs.stat(fullPath)
          if (stats.size >= minSizeBytes) {
            results.push({
              path: fullPath,
              name: entry.name,
              sizeBytes: stats.size,
              lastModified: stats.mtimeMs,
              lastAccessed: stats.atimeMs,
              extension: path.extname(entry.name).toLowerCase(),
              isDirectory: false
            })
          }
        }
      } catch {
        // Skip inaccessible files
      }
    }
  } catch {
    // Skip unreadable dirs
  }

  return results
}

async function scanLargeFilesInternal(
  scanDir?: string,
  minSizeBytes: number = 50 * 1024 * 1024 // 50 MB default
): Promise<LargeFileInfo[]> {
  const targetDirName = scanDir && scanDir.trim().length > 0 ? scanDir : 'Downloads, Desktop, Documents, Movies, Music, Pictures'
  logger.info('largefiles', `Запущено сканирование больших файлов в ${targetDirName} (> ${(minSizeBytes / (1024 * 1024)).toFixed(0)} МБ)...`)
  const home = os.homedir()
  const results: LargeFileInfo[] = []

  if (scanDir && scanDir.trim().length > 0) {
    const res = await scanDirectoryRecursive(scanDir, minSizeBytes, 5, 0)
    results.push(...res)
  } else {
    // Scan common user data folders for fast results without permissions blocks
    const targetFolders = ['Downloads', 'Desktop', 'Documents', 'Movies', 'Music', 'Pictures']
    for (const folder of targetFolders) {
      const folderPath = path.join(home, folder)
      try {
        const stats = await fs.stat(folderPath)
        if (stats.isDirectory()) {
          const res = await scanDirectoryRecursive(folderPath, minSizeBytes, 4, 0)
          results.push(...res)
        }
      } catch {
        // Folder might not exist
      }
    }
  }

  results.sort((a, b) => b.sizeBytes - a.sizeBytes)
  const totalLargeFilesSize = results.reduce((acc, f) => acc + f.sizeBytes, 0)
  logger.success('largefiles', `Поиск больших файлов завершен: найдено ${results.length} файлов, общий объем: ${(totalLargeFilesSize / (1024 * 1024 * 1024)).toFixed(2)} GB`)

  return results
}

// Exported function with caching (60s TTL)
export async function scanLargeFiles(
  scanDir?: string,
  minSizeBytes: number = 50 * 1024 * 1024
): Promise<LargeFileInfo[]> {
  const key = CACHE_KEYS.LARGE_FILES(scanDir, minSizeBytes)
  return withCache(key, () => scanLargeFilesInternal(scanDir, minSizeBytes), CACHE_TTL.LONG)
}

