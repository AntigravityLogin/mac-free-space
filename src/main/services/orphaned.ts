import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { OrphanedItem } from '../../types'
import { getDirectorySize } from './cleaner'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'
import { getWhitelist } from './whitelist'
import { isPathWhitelistedPath } from './pathSafety'


// System components and essential services to always protect
const SYSTEM_WHITELIST = new Set([
  'apple',
  'com.apple',
  'system',
  'clouddocs',
  'mobilesync',
  'icloud',
  'addressbook',
  'callhistory',
  'messages',
  'mail',
  'photos',
  'quicktime',
  'safari',
  'siri',
  'spotlight',
  'voicememos',
  'dock',
  'finder',
  'developer',
  'crashreporter',
  'accounts',
  'keychains',
  'soundflower',
  'quicklook',
  'inputmethods',
  'fonts',
  'colorpickers',
  'audio',
  'macfreespace',
  'cursor',
  'vscode',
  'code'
])

function isSystemWhitelisted(name: string): boolean {
  const lower = name.toLowerCase()
  if (lower.startsWith('com.apple.') || lower.startsWith('apple') || lower.startsWith('.')) {
    return true
  }
  for (const item of SYSTEM_WHITELIST) {
    if (lower === item || lower.startsWith(item + '.') || lower.includes(item)) {
      return true
    }
  }
  return false
}

// Get installed app names and bundle IDs
async function getInstalledAppIdentifiers(): Promise<{ names: Set<string>; bundleIds: Set<string> }> {
  const names = new Set<string>()
  const bundleIds = new Set<string>()

  const appDirs = [
    '/Applications',
    '/System/Applications',
    '/System/Applications/Utilities',
    path.join(os.homedir(), 'Applications')
  ]

  for (const dir of appDirs) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.name.endsWith('.app')) continue
        const rawName = entry.name.replace(/\.app$/, '').toLowerCase()
        names.add(rawName)
        names.add(rawName.replace(/\s+/g, ''))
        names.add(rawName.replace(/[^a-z0-9]/g, ''))

        const plistPath = path.join(dir, entry.name, 'Contents', 'Info.plist')
        try {
          const plistContent = await fs.readFile(plistPath, 'utf8')
          const bundleMatch = plistContent.match(/<key>CFBundleIdentifier<\/key>\s*<string>([^<]+)<\/string>/)
          if (bundleMatch && bundleMatch[1]) {
            const bId = bundleMatch[1].trim().toLowerCase()
            bundleIds.add(bId)
            const parts = bId.split('.')
            if (parts.length >= 2) {
              names.add(parts[parts.length - 1])
            }
          }
        } catch {
          // Ignore
        }
      }
    } catch {
      // Ignore missing dir
    }
  }

  return { names, bundleIds }
}

async function scanOrphanedItemsInternal(): Promise<OrphanedItem[]> {
  logger.info('orphaned', 'Запущено сканирование остатков удаленных программ (Application Support, Caches, Containers, Saved State)...')
  const home = os.homedir()
  const userWhitelist = await getWhitelist()
  const { names: installedNames, bundleIds: installedBundleIds } = await getInstalledAppIdentifiers()

  const locations: Array<{ dir: string; type: 'Application Support' | 'Caches' | 'Containers' | 'Preferences' | 'Saved State' | 'Logs' }> = [
    { dir: path.join(home, 'Library', 'Application Support'), type: 'Application Support' },
    { dir: path.join(home, 'Library', 'Caches'), type: 'Caches' },
    { dir: path.join(home, 'Library', 'Containers'), type: 'Containers' },
    { dir: path.join(home, 'Library', 'Saved Application State'), type: 'Saved State' }
  ]

  const orphanedMap = new Map<string, OrphanedItem>()

  for (const loc of locations) {
    try {
      const entries = await fs.readdir(loc.dir, { withFileTypes: true })
      for (const entry of entries) {
        const entryName = entry.name
        if (entryName.startsWith('.')) continue

        const lowerName = entryName.toLowerCase()
        if (isSystemWhitelisted(lowerName)) continue

        // Check if matching any installed app
        let isInstalled = false
        const cleanName = lowerName.replace(/\.savedstate$/, '').replace(/\.plist$/, '')
        const normalized = cleanName.replace(/[^a-z0-9]/g, '')

        if (installedNames.has(cleanName) || installedNames.has(normalized) || installedBundleIds.has(cleanName)) {
          isInstalled = true
        } else {
          for (const inst of installedNames) {
            if (inst.length > 3 && (cleanName.includes(inst) || inst.includes(cleanName))) {
              isInstalled = true
              break
            }
          }
          if (!isInstalled) {
            for (const bId of installedBundleIds) {
              if (cleanName.includes(bId) || bId.includes(cleanName)) {
                isInstalled = true
                break
              }
            }
          }
        }

        if (!isInstalled) {
          const fullPath = path.join(loc.dir, entryName)
          if (isPathWhitelistedPath(fullPath, userWhitelist)) continue
          try {
            const stats = await fs.stat(fullPath)
            const size = entry.isDirectory() ? await getDirectorySize(fullPath, 2) : stats.size

            if (size > 100 * 1024) { // Only items > 100KB
              const cleanDisplayName = entryName.replace(/\.savedState$/i, '').replace(/^com\.[^.]+\./i, '')
              const groupKey = cleanDisplayName.toLowerCase()

              if (!orphanedMap.has(groupKey)) {
                orphanedMap.set(groupKey, {
                  id: `orphaned-${groupKey}`,
                  name: cleanDisplayName.charAt(0).toUpperCase() + cleanDisplayName.slice(1),
                  originalAppName: entryName,
                  bundleId: entryName.includes('.') ? entryName : undefined,
                  paths: [],
                  totalSizeBytes: 0,
                  lastModified: stats.mtimeMs,
                  description: `Остаточные файлы и настройки от программы "${cleanDisplayName}"`
                })
              }

              const item = orphanedMap.get(groupKey)!
              item.paths.push({
                type: loc.type,
                path: fullPath,
                sizeBytes: size
              })
              item.totalSizeBytes += size
              if (stats.mtimeMs > item.lastModified) {
                item.lastModified = stats.mtimeMs
              }
            }
          } catch {
            // Ignore errors
          }
        }
      }
    } catch {
      // Ignore missing location
    }
  }

  const result = Array.from(orphanedMap.values()).filter(x => x.totalSizeBytes > 0)
  result.sort((a, b) => b.totalSizeBytes - a.totalSizeBytes)
  const totalOrphanedSize = result.reduce((acc, i) => acc + i.totalSizeBytes, 0)
  logger.success('orphaned', `Поиск остатков программ завершен: найдено ${result.length} приложений, общий объем: ${(totalOrphanedSize / (1024 * 1024)).toFixed(1)} МБ`)

  return result
}

// Exported function with caching (60s TTL)
export async function scanOrphanedItems(): Promise<OrphanedItem[]> {
  return withCache(CACHE_KEYS.ORPHANED, scanOrphanedItemsInternal, CACHE_TTL.LONG)
}

