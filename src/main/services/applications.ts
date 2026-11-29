import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { app } from 'electron'
import { AppInfo } from '../../types'
import { getDirectorySize } from './cleaner'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

async function scanInstalledApplicationsInternal(): Promise<AppInfo[]> {
  logger.info('apps', 'Запущено сканирование установленных приложений (/Applications, /System/Applications, ~/Applications)...')
  const appDirs = [
    '/Applications',
    '/System/Applications',
    path.join(os.homedir(), 'Applications')
  ]

  const apps: AppInfo[] = []
  const seenPaths = new Set<string>()

  for (const dir of appDirs) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.name.endsWith('.app')) continue
        const fullPath = path.join(dir, entry.name)
        if (seenPaths.has(fullPath)) continue
        seenPaths.add(fullPath)

        try {
          const stats = await fs.stat(fullPath)
          const appSize = await getDirectorySize(fullPath, 5)

          // Read Info.plist for version if available
          let version = ''
          let bundleId = ''
          try {
            const plistPath = path.join(fullPath, 'Contents', 'Info.plist')
            const plistContent = await fs.readFile(plistPath, 'utf8')
            const versionMatch = plistContent.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)
            if (versionMatch) version = versionMatch[1]

            const bundleMatch = plistContent.match(/<key>CFBundleIdentifier<\/key>\s*<string>([^<]+)<\/string>/)
            if (bundleMatch) bundleId = bundleMatch[1]
          } catch {
            // Ignore plist parse errors
          }

          // Extract app icon as data URL
          let iconDataUrl = ''
          try {
            const nativeIcon = await app.getFileIcon(fullPath, { size: 'normal' })
            iconDataUrl = nativeIcon.toDataURL()
          } catch {
            // Skip icon if not available
          }

          const appName = entry.name.replace(/\.app$/, '')

          apps.push({
            name: appName,
            path: fullPath,
            sizeBytes: appSize,
            version: version || '1.0',
            lastModified: stats.mtimeMs,
            icon: iconDataUrl,
            bundleId,
            totalSizeBytes: appSize
          })
        } catch {
          // Skip inaccessible apps
        }
      }
    } catch {
      // Directory doesn't exist
    }
  }

  // Sort descending by size
  apps.sort((a, b) => b.sizeBytes - a.sizeBytes)
  const totalAppsSize = apps.reduce((acc, a) => acc + a.sizeBytes, 0)
  logger.success('apps', `Сканирование приложений завершено: найдено ${apps.length} программ, общий объем: ${(totalAppsSize / (1024 * 1024 * 1024)).toFixed(2)} GB`)

  return apps
}

// Exported function with caching (5m TTL - rarely changes)
export async function scanInstalledApplications(): Promise<AppInfo[]> {
  return withCache(CACHE_KEYS.APPLICATIONS, scanInstalledApplicationsInternal, CACHE_TTL.VERY_LONG)
}

