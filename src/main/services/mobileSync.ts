import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { MobileBackupInfo } from '../../types'
import { getDirectorySize } from './cleaner'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

async function scanMobileSyncBackupsInternal(): Promise<MobileBackupInfo[]> {
  logger.info('mobilesync', 'Запущено сканирование резервных копий iOS (MobileSync/Backup)...')
  const home = os.homedir()
  const backupDir = path.join(home, 'Library', 'Application Support', 'MobileSync', 'Backup')
  const backups: MobileBackupInfo[] = []

  try {
    const entries = await fs.readdir(backupDir, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const fullPath = path.join(backupDir, entry.name)

      try {
        const stats = await fs.stat(fullPath)
        const sizeBytes = await getDirectorySize(fullPath, 3)

        let deviceName = 'Резервная копия iOS'
        let deviceType = 'Устройство Apple'
        let iosVersion = ''
        let lastBackupDate = new Date(stats.mtimeMs).toLocaleDateString('ru-RU', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        })
        let serialNumber = ''

        // Parse Info.plist if present
        const infoPlistPath = path.join(fullPath, 'Info.plist')
        try {
          const plistContent = await fs.readFile(infoPlistPath, 'utf8')
          
          const nameMatch = plistContent.match(/<key>Device Name<\/key>\s*<string>([^<]+)<\/string>/)
          if (nameMatch) deviceName = nameMatch[1]

          const prodMatch = plistContent.match(/<key>Product Type<\/key>\s*<string>([^<]+)<\/string>/)
          if (prodMatch) deviceType = prodMatch[1]

          const verMatch = plistContent.match(/<key>Product Version<\/key>\s*<string>([^<]+)<\/string>/)
          if (verMatch) iosVersion = verMatch[1]

          const dateMatch = plistContent.match(/<key>Last Backup Date<\/key>\s*<date>([^<]+)<\/date>/)
          if (dateMatch) {
            const parsedDate = new Date(dateMatch[1])
            if (!isNaN(parsedDate.getTime())) {
              lastBackupDate = parsedDate.toLocaleDateString('ru-RU', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              })
            }
          }

          const serialMatch = plistContent.match(/<key>Serial Number<\/key>\s*<string>([^<]+)<\/string>/)
          if (serialMatch) serialNumber = serialMatch[1]
        } catch {
          // Fallback to directory timestamp
        }

        // Friendly device types
        if (deviceType.startsWith('iPhone')) deviceType = 'iPhone'
        else if (deviceType.startsWith('iPad')) deviceType = 'iPad'
        else if (deviceType.startsWith('iPod')) deviceType = 'iPod touch'

        backups.push({
          id: entry.name,
          deviceName,
          deviceType,
          iosVersion: iosVersion ? `iOS ${iosVersion}` : '',
          lastBackupDate,
          backupDateTimestamp: stats.mtimeMs,
          sizeBytes,
          path: fullPath,
          serialNumber: serialNumber || undefined
        })
      } catch {
        // Skip
      }
    }
  } catch (err: any) {
    logger.warn('mobilesync', `Папка резервных копий MobileSync не найдена: ${err.message}`)
  }

  backups.sort((a, b) => b.sizeBytes - a.sizeBytes)
  const totalBackupsSize = backups.reduce((acc, b) => acc + b.sizeBytes, 0)
  logger.success('mobilesync', `Сканирование iOS бэкапов завершено: найдено ${backups.length} копий, общий объем: ${(totalBackupsSize / (1024 * 1024 * 1024)).toFixed(2)} GB`)

  return backups
}

// Exported function with caching (5m TTL - rarely changes)
export async function scanMobileSyncBackups(): Promise<MobileBackupInfo[]> {
  return withCache(CACHE_KEYS.MOBILE_SYNC, scanMobileSyncBackupsInternal, CACHE_TTL.VERY_LONG)
}

