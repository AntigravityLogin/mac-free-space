import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { DownloadItem } from '../../types'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

const INSTALLER_EXTS = new Set(['.dmg', '.pkg', '.iso', '.app.zip'])
const ARCHIVE_EXTS = new Set(['.zip', '.tar', '.gz', '.tgz', '.7z', '.rar', '.bz2', '.xz'])
const MEDIA_EXTS = new Set(['.mp4', '.mov', '.mkv', '.avi', '.mp3', '.wav', '.flac', '.png', '.jpg', '.jpeg', '.gif', '.webp'])
const DOC_EXTS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.csv', '.txt', '.pages', '.numbers'])

async function scanDownloadsFolderInternal(): Promise<DownloadItem[]> {
  logger.info('downloads', 'Запущено сканирование папки Загрузки (~/Downloads)...')
  const home = os.homedir()
  const downloadsDir = path.join(home, 'Downloads')
  const items: DownloadItem[] = []

  const now = Date.now()
  const ONE_DAY = 24 * 60 * 60 * 1000

  try {
    const entries = await fs.readdir(downloadsDir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const fullPath = path.join(downloadsDir, entry.name)

      try {
        const stats = await fs.stat(fullPath)
        const ext = path.extname(entry.name).toLowerCase()
        let category: 'installer' | 'archive' | 'media' | 'document' | 'other' = 'other'

        if (INSTALLER_EXTS.has(ext)) category = 'installer'
        else if (ARCHIVE_EXTS.has(ext)) category = 'archive'
        else if (MEDIA_EXTS.has(ext)) category = 'media'
        else if (DOC_EXTS.has(ext)) category = 'document'

        const ageDays = (now - stats.mtimeMs) / ONE_DAY
        let ageCategory: 'recent' | 'month' | 'quarter' | 'old' = 'recent'
        if (ageDays > 180) ageCategory = 'old'
        else if (ageDays > 90) ageCategory = 'quarter'
        else if (ageDays > 30) ageCategory = 'month'

        items.push({
          id: fullPath,
          name: entry.name,
          path: fullPath,
          sizeBytes: stats.size,
          lastModified: stats.mtimeMs,
          category,
          extension: ext || (entry.isDirectory() ? 'folder' : 'file'),
          ageCategory
        })
      } catch {
        // Skip unreadable files
      }
    }
  } catch (err: any) {
    logger.warn('downloads', `Ошибка чтения папки Загрузки: ${err.message}`)
  }

  items.sort((a, b) => b.sizeBytes - a.sizeBytes)
  const totalDownloadsSize = items.reduce((acc, i) => acc + i.sizeBytes, 0)
  logger.success('downloads', `Сканирование Загрузок завершено: найдено ${items.length} файлов, общий объем: ${(totalDownloadsSize / (1024 * 1024)).toFixed(1)} МБ`)

  return items
}

// Exported function with caching (30s TTL)
export async function scanDownloadsFolder(): Promise<DownloadItem[]> {
  return withCache(CACHE_KEYS.DOWNLOADS, scanDownloadsFolderInternal, CACHE_TTL.MEDIUM)
}

