import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { exec } from 'child_process'
import { promisify } from 'util'
import { StartupItem } from '../../types'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache, scanCache } from './cache'

const execAsync = promisify(exec)

async function scanStartupItemsInternal(): Promise<StartupItem[]> {
  logger.info('startup', 'Запущено сканирование элементов автозагрузки (LaunchAgents, LaunchDaemons)...')
  const home = os.homedir()
  const locations: Array<{ dir: string; type: 'User LaunchAgent' | 'Global LaunchAgent' | 'System LaunchDaemon' }> = [
    { dir: path.join(home, 'Library', 'LaunchAgents'), type: 'User LaunchAgent' },
    { dir: '/Library/LaunchAgents', type: 'Global LaunchAgent' },
    { dir: '/Library/LaunchDaemons', type: 'System LaunchDaemon' }
  ]

  // Get active launchctl items
  const runningLabels = new Map<string, number>()
  try {
    const { stdout } = await execAsync('launchctl list 2>/dev/null || true')
    const lines = stdout.split('\n')
    for (const line of lines) {
      // Format: PID Status Label
      const parts = line.trim().split(/\s+/)
      if (parts.length >= 3) {
        const pidStr = parts[0]
        const label = parts.slice(2).join(' ')
        const pid = parseInt(pidStr, 10)
        if (!isNaN(pid) && pid > 0) {
          runningLabels.set(label, pid)
        } else if (pidStr !== '-' && !isNaN(parseInt(pidStr, 10))) {
          runningLabels.set(label, parseInt(pidStr, 10))
        }
      }
    }
  } catch (e) {
    // Ignore launchctl list errors
  }

  const items: StartupItem[] = []

  for (const loc of locations) {
    try {
      const entries = await fs.readdir(loc.dir, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.name.endsWith('.plist') && !entry.name.endsWith('.plist.disabled')) continue
        const fullPath = path.join(loc.dir, entry.name)

        try {
          const content = await fs.readFile(fullPath, 'utf8')

          let label = entry.name.replace(/\.plist(\.disabled)?$/, '')
          const labelMatch = content.match(/<key>Label<\/key>\s*<string>([^<]+)<\/string>/)
          if (labelMatch) label = labelMatch[1]

          let programPath = ''
          const progMatch = content.match(/<key>Program<\/key>\s*<string>([^<]+)<\/string>/)
          if (progMatch) {
            programPath = progMatch[1]
          } else {
            const argsMatch = content.match(/<key>ProgramArguments<\/key>\s*<array>\s*<string>([^<]+)<\/string>/)
            if (argsMatch) programPath = argsMatch[1]
          }

          let runAtLoad = true
          if (content.includes('<key>RunAtLoad</key>\s*<false/>')) {
            runAtLoad = false
          }

          const isDisabled = entry.name.endsWith('.disabled') || content.includes('<key>Disabled</key>\s*<true/>')
          const pid = runningLabels.get(label)
          const isRunning = pid !== undefined || runningLabels.has(label)

          let displayName = label
          const parts = label.split('.')
          if (parts.length > 1) {
            displayName = parts[parts.length - 1]
          }

          items.push({
            id: fullPath,
            name: displayName.charAt(0).toUpperCase() + displayName.slice(1),
            label,
            path: fullPath,
            programPath: programPath || undefined,
            runAtLoad,
            type: loc.type,
            disabled: isDisabled,
            running: isRunning,
            pid: pid
          })
        } catch {
          // Skip unreadable plist
        }
      }
    } catch {
      // Directory doesn't exist
    }
  }

  items.sort((a, b) => a.name.localeCompare(b.name))
  logger.success('startup', `Сканирование автозагрузки завершено: найдено ${items.length} служб/агентов`)
  return items
}

// Exported function with caching (60s TTL)
export async function scanStartupItems(): Promise<StartupItem[]> {
  return withCache(CACHE_KEYS.STARTUP_ITEMS, scanStartupItemsInternal, CACHE_TTL.LONG)
}

export async function toggleStartupItem(itemPath: string): Promise<{ success: boolean; newPath?: string; error?: string }> {
  try {
    const isEnabling = itemPath.endsWith('.disabled')
    let targetPath = itemPath
    let actualPlistPath = itemPath

    if (isEnabling) {
      targetPath = itemPath.replace(/\.disabled$/, '')
      actualPlistPath = targetPath
      await fs.rename(itemPath, targetPath)
      logger.success('startup', `Служба автозагрузки включена: ${path.basename(targetPath)}`)
      
      // Automatically start/load it when enabling
      try {
        const uid = process.getuid ? process.getuid() : 501
        await execAsync(`launchctl bootstrap gui/${uid} "${actualPlistPath}" 2>/dev/null || launchctl load "${actualPlistPath}" 2>/dev/null || true`)
      } catch {}
    } else {
      targetPath = itemPath + '.disabled'
      actualPlistPath = itemPath

      // Try to unload/bootout before disabling
      try {
        const content = await fs.readFile(itemPath, 'utf8').catch(() => '')
        let fileLabel = path.basename(itemPath).replace(/\.plist$/, '')
        const labelMatch = content.match(/<key>Label<\/key>\s*<string>([^<]+)<\/string>/)
        if (labelMatch) fileLabel = labelMatch[1]

        const uid = process.getuid ? process.getuid() : 501
        await execAsync(`launchctl bootout gui/${uid}/${fileLabel} 2>/dev/null || launchctl bootout gui/${uid} "${itemPath}" 2>/dev/null || launchctl unload "${itemPath}" 2>/dev/null || true`)
      } catch {}

      await fs.rename(itemPath, targetPath)
      logger.info('startup', `Служба автозагрузки отключена: ${path.basename(targetPath)}`)
    }
    return { success: true, newPath: targetPath }
  } catch (err: any) {
    logger.error('startup', `Ошибка переключения автозагрузки для ${itemPath}: ${err.message}`)
    return { success: false, error: err.message }
  }
}

export async function stopStartupItem(itemPath: string, label: string): Promise<{ success: boolean; error?: string }> {
  try {
    const uid = process.getuid ? process.getuid() : 501
    // Try modern bootout first, then unload
    await execAsync(`launchctl bootout gui/${uid}/${label} 2>/dev/null || launchctl bootout gui/${uid} "${itemPath}" 2>/dev/null || launchctl unload "${itemPath}" 2>/dev/null || true`)
    logger.success('startup', `Служба остановлена: ${label}`)
    // Invalidate startup cache after change
    scanCache.invalidate(CACHE_KEYS.STARTUP_ITEMS)
    return { success: true }
  } catch (err: any) {
    logger.error('startup', `Ошибка остановки службы ${label}: ${err.message}`)
    return { success: false, error: err.message }
  }
}

export async function startStartupItem(itemPath: string): Promise<{ success: boolean; error?: string }> {
  try {
    const uid = process.getuid ? process.getuid() : 501
    await execAsync(`launchctl bootstrap gui/${uid} "${itemPath}" 2>/dev/null || launchctl load "${itemPath}" 2>/dev/null`)
    logger.success('startup', `Служба запущена: ${path.basename(itemPath)}`)
    // Invalidate startup cache after change
    scanCache.invalidate(CACHE_KEYS.STARTUP_ITEMS)
    return { success: true }
  } catch (err: any) {
    logger.error('startup', `Ошибка запуска службы ${itemPath}: ${err.message}`)
    return { success: false, error: err.message }
  }
}


