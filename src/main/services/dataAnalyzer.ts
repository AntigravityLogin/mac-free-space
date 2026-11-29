import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { DataFolderDrilldown, DataFolderItem, DataVolumeSummary } from '../../types'
import { getDiskUsage } from './disk'
import { logger } from './logger'
import { directoryScanner } from './scanner'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

const DATA_VOLUME_ROOT = '/System/Volumes/Data'

// Helper to determine risk level and category
function categorizeDataEntry(itemPath: string, itemName: string, isDir: boolean): {
  category: DataFolderItem['category']
  riskLevel: DataFolderItem['riskLevel']
  canClean: boolean
  description: string
} {
  const norm = itemPath.replace(/\/$/, '')
  const home = os.homedir()

  // Critical macOS firmlinks and system folders
  if (
    norm === '/System/Volumes/Data/System' ||
    norm === '/System/Volumes/Data/usr' ||
    norm === '/System/Volumes/Data/cores' ||
    norm === '/System/Volumes/Data/mnt' ||
    norm === '/System/Volumes/Data/sw' ||
    norm === '/System/Volumes/Data/Volumes' ||
    norm === '/System/Volumes/Data/private/var/db'
  ) {
    return {
      category: 'system',
      riskLevel: 'protected',
      canClean: false,
      description: 'Критический системный раздел и Firmlink macOS.'
    }
  }

  // System databases & indexing
  if (itemName.startsWith('.Spotlight') || itemName === '.DocumentRevisions-V100' || itemName === '.fseventsd') {
    return {
      category: 'database',
      riskLevel: 'protected',
      canClean: false,
      description: 'Системная база данных индексации, версионности или файловых событий.'
    }
  }

  // Temporary
  if (itemName === '.TemporaryItems' || norm === '/System/Volumes/Data/private/tmp' || itemName === 'tmp') {
    return {
      category: 'cache',
      riskLevel: 'safe',
      canClean: true,
      description: 'Временные системные файлы и буферы процессов.'
    }
  }

  // Users folder
  if (norm === '/System/Volumes/Data/Users' || norm.startsWith('/System/Volumes/Data/Users/')) {
    if (norm === path.join(home, 'Library/Caches') || norm.includes('/Caches')) {
      return {
        category: 'cache',
        riskLevel: 'safe',
        canClean: true,
        description: 'Кэши приложений пользователя.'
      }
    }
    if (norm === path.join(home, 'Library/Logs') || norm.includes('/Logs')) {
      return {
        category: 'cache',
        riskLevel: 'safe',
        canClean: true,
        description: 'Журналы событий и дампы сбоев.'
      }
    }
    if (norm === path.join(home, '.Trash')) {
      return {
        category: 'cache',
        riskLevel: 'safe',
        canClean: true,
        description: 'Корзина пользователя.'
      }
    }
    return {
      category: 'users',
      riskLevel: 'review',
      canClean: false,
      description: 'Файлы, профили и персональные данные пользователей.'
    }
  }

  // Applications
  if (norm === '/System/Volumes/Data/Applications' || norm.startsWith('/System/Volumes/Data/Applications/')) {
    return {
      category: 'apps',
      riskLevel: 'review',
      canClean: false,
      description: 'Установленные прикладные программы macOS.'
    }
  }

  // Global Library
  if (norm === '/System/Volumes/Data/Library' || norm.startsWith('/System/Volumes/Data/Library/')) {
    if (norm.includes('/Caches') || norm.includes('/Logs')) {
      return {
        category: 'cache',
        riskLevel: 'safe',
        canClean: true,
        description: 'Системные кэши и журналы.'
      }
    }
    return {
      category: 'library',
      riskLevel: 'review',
      canClean: false,
      description: 'Системные библиотеки, компоненты фреймворков и данные служб.'
    }
  }

  // Private / var
  if (norm === '/System/Volumes/Data/private' || norm.startsWith('/System/Volumes/Data/private/')) {
    if (norm === '/System/Volumes/Data/private/var/log') {
      return {
        category: 'cache',
        riskLevel: 'safe',
        canClean: true,
        description: 'Системные логи и журналы демонов.'
      }
    }
    if (norm === '/System/Volumes/Data/private/var/vm') {
      return {
        category: 'system',
        riskLevel: 'protected',
        canClean: false,
        description: 'Виртуальная память, своп и файл гибернации sleepimage.'
      }
    }
    return {
      category: 'private',
      riskLevel: 'protected',
      canClean: false,
      description: 'Служебные скрытые директории Unix-подсистемы macOS (/private/var).'
    }
  }

  // Package managers
  if (norm === '/System/Volumes/Data/opt' || norm.startsWith('/System/Volumes/Data/opt/')) {
    return {
      category: 'opt',
      riskLevel: 'review',
      canClean: false,
      description: 'Сторонние менеджеры пакетов (Homebrew, MacPorts, CLI инструменты).'
    }
  }

  return {
    category: isDir ? 'other' : 'other',
    riskLevel: 'review',
    canClean: false,
    description: isDir ? 'Каталог тома Data.' : 'Файл тома Data.'
  }
}
async function measureItemSize(itemPath: string, isDirectory: boolean): Promise<{ sizeBytes: number; subItemCount: number; accessible: boolean }> {
  if (!isDirectory) {
    try {
      const stats = await fs.stat(itemPath)
      return { sizeBytes: stats.size, subItemCount: 1, accessible: true }
    } catch {
      return { sizeBytes: 0, subItemCount: 0, accessible: false }
    }
  }

  let subItemCount = 0
  let accessible = true

  try {
    const entries = await fs.readdir(itemPath, { withFileTypes: true })
    subItemCount = entries.length
  } catch {
    accessible = false
  }

  // Use unified scanner for all directory size calculations
  try {
    const result = await directoryScanner.getDirectorySize(itemPath, { maxDepth: 15 })
    return { sizeBytes: result.sizeBytes, subItemCount, accessible: result.completed && accessible }
  } catch {
    return { sizeBytes: 0, subItemCount, accessible: false }
  }
}


// Check if a path exists and resolve valid Data path
export function resolveDataPath(targetPath?: string): string {
  if (!targetPath || targetPath.trim() === '') {
    return DATA_VOLUME_ROOT
  }

  let p = targetPath.trim()
  if (p.startsWith('~')) {
    p = path.join(os.homedir(), p.slice(1))
  }

  // If path doesn't start with /System/Volumes/Data but refers to a root alias (e.g. /Users, /Applications, /Library), map it
  if (!p.startsWith('/System/Volumes/Data') && (p.startsWith('/Users') || p.startsWith('/Applications') || p.startsWith('/Library') || p.startsWith('/private') || p.startsWith('/opt'))) {
    const candidate = path.join('/System/Volumes/Data', p)
    return candidate
  }

  return p
}

/**
 * Validates that a resolved path is within the allowed Data volume root.
 * Prevents path traversal attacks (e.g., ../../../etc/passwd).
 */
export function validateDataPath(resolvedPath: string): string {
  const normalized = path.resolve(resolvedPath)
  const allowedRoot = path.resolve(DATA_VOLUME_ROOT)

  if (!normalized.startsWith(allowedRoot + path.sep) && normalized !== allowedRoot) {
    throw new Error(`Path traversal attempt blocked: ${resolvedPath} is outside allowed root ${DATA_VOLUME_ROOT}`)
  }

  return normalized
}

async function getDataVolumeSummaryInternal(): Promise<DataVolumeSummary> {
  logger.info('disk', 'Запрос сводки тома /System/Volumes/Data...')
  const disk = await getDiskUsage()
  const dataVol = disk.apfsVolumes?.find(v => v.roles.includes('Data'))

  const totalDiskBytes = disk.totalBytes
  const freeBytes = disk.freeBytes
  const totalDataVolumeBytes = disk.dataBytes || dataVol?.capacityInUse || disk.usedBytes

  // Scan root of /System/Volumes/Data
  const drilldown = await scanDataFolder(DATA_VOLUME_ROOT)

  return {
    dataVolumePath: DATA_VOLUME_ROOT,
    totalDataVolumeBytes,
    freeBytes,
    totalDiskBytes,
    scannedRootCategories: drilldown.items,
    isAPFS: Boolean(disk.isAPFS),
    apfsRole: dataVol?.role || 'Data'
  }
}

export async function getDataVolumeSummary(): Promise<DataVolumeSummary> {
  return withCache(CACHE_KEYS.DATA_VOLUME_SUMMARY, getDataVolumeSummaryInternal, CACHE_TTL.LONG)
}

async function scanDataFolderInternal(folderPath: string): Promise<DataFolderDrilldown> {
  const resolvedPath = validateDataPath(resolveDataPath(folderPath))
  logger.info('disk', `Сканирование директории тома Data: ${resolvedPath}`)

  let entries: Array<{ name: string; isDirectory: boolean; isSymlink: boolean }> = []

  try {
    const rawEntries = await fs.readdir(resolvedPath, { withFileTypes: true })
    entries = rawEntries.map(e => ({
      name: e.name,
      isDirectory: e.isDirectory(),
      isSymlink: e.isSymbolicLink()
    }))
  } catch (err: any) {
    logger.warn('disk', `Не удалось прочитать содержимое ${resolvedPath}: ${err.message}`)
    return {
      currentPath: resolvedPath,
      parentPath: resolvedPath === DATA_VOLUME_ROOT ? null : path.dirname(resolvedPath),
      totalSizeBytes: 0,
      itemCount: 0,
      items: [],
      breadcrumbs: buildBreadcrumbs(resolvedPath)
    }
  }

  const items: DataFolderItem[] = []

  // Process items in parallel batches
  const batchSize = 8
  for (let i = 0; i < entries.length; i += batchSize) {
    const chunk = entries.slice(i, i + batchSize)
    const chunkResults = await Promise.all(
      chunk.map(async (entry) => {
        const fullItemPath = path.join(resolvedPath, entry.name)
        let stats: any = null

        try {
          stats = await fs.stat(fullItemPath)
        } catch {
          // Handled in measureItemSize
        }

        const isDir = stats ? stats.isDirectory() : entry.isDirectory
        const { sizeBytes, subItemCount, accessible } = await measureItemSize(fullItemPath, isDir)
        const meta = categorizeDataEntry(fullItemPath, entry.name, isDir)

        let desc = meta.description
        if (!accessible) {
          desc = `${desc} ⚠️ Ограниченный доступ (требуется Full Disk Access или Root).`
        }

        const item: DataFolderItem = {
          id: `${resolvedPath}/${entry.name}`,
          name: entry.name,
          path: fullItemPath,
          sizeBytes,
          itemCount: isDir ? subItemCount : 1,
          isDirectory: isDir,
          isSymlink: entry.isSymlink,
          category: meta.category,
          riskLevel: meta.riskLevel,
          canClean: meta.canClean,
          description: desc,
          lastModified: stats?.mtimeMs || Date.now(),
          subItemCount,
          accessible
        }

        return item
      })
    )

    items.push(...chunkResults)
  }

  // Calculate total size of this folder
  const totalSizeBytes = items.reduce((acc, it) => acc + it.sizeBytes, 0)

  // Calculate percentage of total for each item
  for (const it of items) {
    it.percentageOfTotal = totalSizeBytes > 0 ? Math.round((it.sizeBytes / totalSizeBytes) * 100) : 0
  }

  // Sort descending by size
  items.sort((a, b) => b.sizeBytes - a.sizeBytes)

  const parentPath = resolvedPath === DATA_VOLUME_ROOT || resolvedPath === '/' ? null : path.dirname(resolvedPath)

  logger.success('disk', `Директория ${resolvedPath} просканирована: элементов: ${items.length}, суммарный объем: ${(totalSizeBytes / (1024 * 1024 * 1024)).toFixed(2)} GB`)

  return {
    currentPath: resolvedPath,
    parentPath,
    totalSizeBytes,
    itemCount: items.length,
    items,
    breadcrumbs: buildBreadcrumbs(resolvedPath)
  }
}

// Exported function with caching (30s TTL)
export async function scanDataFolder(folderPath: string): Promise<DataFolderDrilldown> {
  const key = CACHE_KEYS.DATA_FOLDER(folderPath)
  return withCache(key, () => scanDataFolderInternal(folderPath), CACHE_TTL.MEDIUM)
}

function buildBreadcrumbs(currentPath: string): Array<{ name: string; path: string }> {
  const parts = currentPath.split('/').filter(Boolean)
  const breadcrumbs: Array<{ name: string; path: string }> = []

  let accPath = ''
  for (let i = 0; i < parts.length; i++) {
    accPath += '/' + parts[i]
    let label = parts[i]
    if (i === 2 && parts[0] === 'System' && parts[1] === 'Volumes' && parts[2] === 'Data') {
      label = 'Data (Том)'
    }
    breadcrumbs.push({
      name: label,
      path: accPath
    })
  }

  return breadcrumbs
}
