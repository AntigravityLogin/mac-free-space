import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { shell } from 'electron'
import { CleanableItem, CleanResult } from '../../types'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache, invalidateDiskCaches } from './cache'
import { directoryScanner } from './scanner'
import { notificationService } from './notifications'
import { isPathWhitelisted } from './whitelist'
import { recordCleanup } from './history'
import { validateCleanPath } from './pathSafety'

export { validateCleanPath, ALLOWED_CLEAN_ROOTS } from './pathSafety'

/**
 * Get directory size using unified DirectoryScanner
 * @deprecated Use directoryScanner.getDirectorySize() directly for new code
 */
export async function getDirectorySize(dirPath: string, maxDepth = 20): Promise<number> {
  const result = await directoryScanner.getDirectorySize(dirPath, { maxDepth })
  return result.sizeBytes
}

async function scanChildren(dirPath: string): Promise<{ sizeBytes: number; subItems: Array<{ name: string; path: string; sizeBytes: number }> }> {
  const subItems: Array<{ name: string; path: string; sizeBytes: number }> = []
  let sizeBytes = 0
  const entries = await fs.readdir(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    const entryPath = path.join(dirPath, entry.name)
    try {
      const sz = entry.isDirectory() ? await getDirectorySize(entryPath, 3) : (await fs.stat(entryPath)).size
      if (sz > 0) {
        subItems.push({ name: entry.name, path: entryPath, sizeBytes: sz })
        sizeBytes += sz
      }
    } catch {
      // Skip unreadable entries
    }
  }
  subItems.sort((a, b) => b.sizeBytes - a.sizeBytes)
  return { sizeBytes, subItems }
}

async function scanSmartCleanItemsInternal(): Promise<CleanableItem[]> {
  logger.info('cleaner', 'Запущено сканирование Умной очистки (~/Library/Caches, ~/Library/Logs, ~/.Trash)...')
  const home = os.homedir()
  const items: CleanableItem[] = []

  // 1. User Caches (~/Library/Caches)
  const cachesPath = path.join(home, 'Library', 'Caches')
  try {
    const cacheEntries = await fs.readdir(cachesPath, { withFileTypes: true })
    const subItems: Array<{ name: string; path: string; sizeBytes: number }> = []
    let totalCaches = 0

    // Process top-level cache folders
    for (const entry of cacheEntries) {
      if (entry.name.startsWith('.')) continue
      const entryPath = path.join(cachesPath, entry.name)
      try {
        const sz = entry.isDirectory() ? await getDirectorySize(entryPath, 2) : (await fs.stat(entryPath)).size
        if (sz > 500 * 1024) { // Only list caches > 500KB for cleaner UI
          subItems.push({
            name: entry.name,
            path: entryPath,
            sizeBytes: sz
          })
        }
        totalCaches += sz
      } catch {
        // Skip
      }
    }

    subItems.sort((a, b) => b.sizeBytes - a.sizeBytes)

    if (totalCaches > 0) {
      items.push({
        id: 'user-caches',
        name: 'Кэш приложений пользователя',
        path: cachesPath,
        category: 'cache',
        sizeBytes: totalCaches,
        description: 'Временные файлы и кэши браузеров, мессенджеров и прикладных программ.',
        removable: true,
        subItems
      })
    }
  } catch (err: any) {
    logger.warn('cleaner', `Не удалось просканировать кэши: ${err.message}`)
  }

  // 2. User Logs (~/Library/Logs) — children as subItems so the Logs
  // directory itself (a protected root) is never deleted directly.
  const logsPath = path.join(home, 'Library', 'Logs')
  try {
    const { sizeBytes: logSize, subItems: logSubItems } = await scanChildren(logsPath)
    if (logSize > 0) {
      items.push({
        id: 'user-logs',
        name: 'Пользовательские логи и отчеты',
        path: logsPath,
        category: 'log',
        sizeBytes: logSize,
        description: 'Журналы событий и дампы сбоев программ.',
        removable: true,
        subItems: logSubItems
      })
    }
  } catch (err: any) {
    logger.warn('cleaner', `Не удалось просканировать логи: ${err.message}`)
  }

  // 3. User Trash (~/.Trash) — children as subItems (never the .Trash dir itself)
  const trashPath = path.join(home, '.Trash')
  try {
    const { sizeBytes: trashSize, subItems: trashSubItems } = await scanChildren(trashPath)
    if (trashSize > 0) {
      items.push({
        id: 'user-trash',
        name: 'Корзина macOS',
        path: trashPath,
        category: 'trash',
        sizeBytes: trashSize,
        description: 'Файлы, удаленные пользователем и занимающие место в корзине.',
        removable: true,
        subItems: trashSubItems
      })
    }
  } catch (err: any) {
    logger.warn('cleaner', `Не удалось просканировать корзину: ${err.message}`)
  }

  // 4. Browser AI Models (OptGuide / weights.bin ~4 GB)
  const aiModelTargets = [
    { name: 'Google Chrome (OptGuide / weights.bin)', relPath: 'Library/Application Support/Google/Chrome/OptGuideOnDeviceModel' },
    { name: 'Google Chrome Beta (OptGuide / weights.bin)', relPath: 'Library/Application Support/Google/Chrome Beta/OptGuideOnDeviceModel' },
    { name: 'Google Chrome Canary (OptGuide / weights.bin)', relPath: 'Library/Application Support/Google/Chrome Canary/OptGuideOnDeviceModel' },
    { name: 'Google Chrome Dev (OptGuide / weights.bin)', relPath: 'Library/Application Support/Google/Chrome Dev/OptGuideOnDeviceModel' },
    { name: 'Brave Browser (OptGuide / weights.bin)', relPath: 'Library/Application Support/BraveSoftware/Brave-Browser/OptGuideOnDeviceModel' },
    { name: 'Microsoft Edge (OptGuide / weights.bin)', relPath: 'Library/Application Support/Microsoft Edge/OptGuideOnDeviceModel' },
    { name: 'Arc Browser (OptGuide / weights.bin)', relPath: 'Library/Application Support/Arc/User Data/OptGuideOnDeviceModel' },
    { name: 'Yandex Browser (OptGuide / weights.bin)', relPath: 'Library/Application Support/Yandex/YandexBrowser/OptGuideOnDeviceModel' }
  ]

  const aiSubItems: Array<{ name: string; path: string; sizeBytes: number }> = []
  let totalAiSize = 0

  for (const target of aiModelTargets) {
    const fullPath = path.join(home, target.relPath)
    try {
      const stats = await fs.stat(fullPath)
      const sz = stats.isDirectory() ? await getDirectorySize(fullPath, 5) : stats.size
      if (sz > 0) {
        aiSubItems.push({
          name: target.name,
          path: fullPath,
          sizeBytes: sz
        })
        totalAiSize += sz
      }
    } catch {
      // Path does not exist
    }
  }

  if (totalAiSize > 0) {
    items.push({
      id: 'ai-weights',
      name: 'Встроенные модели ИИ браузеров (weights.bin)',
      path: aiSubItems[0].path,
      category: 'cache',
      sizeBytes: totalAiSize,
      description: 'Локальные веса нейросетей (Gemini Nano weights.bin ~4 ГБ), автоматически загруженные Chrome / Chrome Beta.',
      removable: true,
      subItems: aiSubItems
    })
  }

  const totalFound = items.reduce((acc, item) => acc + item.sizeBytes, 0)
  logger.success('cleaner', `Сканирование Умной очистки завершено: найдено категорий: ${items.length}, общий объем: ${(totalFound / (1024 * 1024)).toFixed(1)} МБ`, {
    categories: items.map(i => ({ name: i.name, sizeBytes: i.sizeBytes, path: i.path }))
  })

  return items
}

// Exported function with caching (30s TTL)
export async function scanSmartCleanItems(): Promise<CleanableItem[]> {
  return withCache(CACHE_KEYS.SMART_CLEAN, scanSmartCleanItemsInternal, CACHE_TTL.MEDIUM)
}

export async function cleanItems(paths: string[], permanent = false, source = 'cleaner'): Promise<CleanResult> {
  logger.info('cleaner', `Запущена очистка ${paths.length} элементов (режим: ${permanent ? 'навсегда' : 'перемещение в Корзину'})`, { paths })
  const result: CleanResult = {
    freedBytes: 0,
    deletedPaths: [],
    failedPaths: []
  }

  for (const itemPath of paths) {
    try {
      // SECURITY: Validate path is within allowed directories
      const validatedPath = validateCleanPath(itemPath)

      // SECURITY: Respect the user's whitelist (path or any parent whitelisted)
      if (await isPathWhitelisted(validatedPath)) {
        result.failedPaths.push({ path: itemPath, error: 'Путь находится в белом списке и защищён от очистки' })
        logger.warn('cleaner', `Пропущен защищённый путь из белого списка: ${validatedPath}`)
        continue
      }

      const stats = await fs.stat(validatedPath)
      const isDir = stats.isDirectory()
      const size = isDir ? await getDirectorySize(validatedPath, 3) : stats.size

      // Items already inside ~/.Trash: "move to trash" is a no-op error there,
      // so permanent removal is the correct semantics (emptying the trash).
      const alreadyInTrash = path.basename(path.dirname(validatedPath)) === '.Trash'
      if (permanent || alreadyInTrash) {
        try {
          await fs.rm(validatedPath, { recursive: true, force: true })
        } catch (rmErr: any) {
          // If permission denied (common with Go mod cache 0555 dirs), chmod recursively using fs and remove
          try {
            await chmodRecursive(validatedPath, 0o700)
            await fs.rm(validatedPath, { recursive: true, force: true })
          } catch {
            throw rmErr
          }
        }
      } else {
        await shell.trashItem(validatedPath)
      }

      result.freedBytes += size
      result.deletedPaths.push(validatedPath)
      logger.info('cleaner', `Успешно удалено: ${validatedPath} (${(size / (1024 * 1024)).toFixed(2)} МБ)`)
    } catch (err: any) {
      result.failedPaths.push({
        path: itemPath,
        error: err.message || 'Ошибка удаления'
      })
      logger.error('cleaner', `Ошибка при удалении ${itemPath}: ${err.message}`)
    }
  }

  if (result.failedPaths.length > 0) {
    logger.warn('cleaner', `Очистка завершена частично. Освобождено ${(result.freedBytes / (1024 * 1024)).toFixed(1)} МБ. Ошибок: ${result.failedPaths.length}`, result)
  } else {
    logger.success('cleaner', `Очистка успешно выполнена. Освобождено ${(result.freedBytes / (1024 * 1024)).toFixed(1)} МБ, файлов: ${result.deletedPaths.length}`)
  }

  // Invalidate caches after successful cleanup
  if (result.deletedPaths.length > 0) {
    invalidateDiskCaches()
    await recordCleanup({ source, freedBytes: result.freedBytes, itemCount: result.deletedPaths.length, permanent })
  }

  // Show macOS notification
  if (result.deletedPaths.length > 0 && result.freedBytes > 0) {
    notificationService.showCleanupComplete(result.freedBytes, result.deletedPaths.length)
  }

  return result
}


/**
 * Recursively changes permissions of a directory and its contents.
 * Used as a safe alternative to `chmod -R` shell command.
 */
async function chmodRecursive(dirPath: string, mode: number): Promise<void> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true })

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name)
    try {
      await fs.chmod(fullPath, mode)
      if (entry.isDirectory() && !entry.isSymbolicLink()) {
        await chmodRecursive(fullPath, mode)
      }
    } catch {
      // Ignore individual file errors, continue with others
    }
  }

  // Finally change the directory itself
  try {
    await fs.chmod(dirPath, mode)
  } catch {
    // Ignore
  }
}

