import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { StartupItem } from '../../types'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache, scanCache } from './cache'

const execFileAsync = promisify(execFile)

/** Directories startup items may legitimately live in. Anything else is rejected. */
export const STARTUP_ALLOWED_DIRS: string[] = [
  path.join(os.homedir(), 'Library', 'LaunchAgents'),
  '/Library/LaunchAgents',
  '/Library/LaunchDaemons',
]

const LAUNCH_LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$/

/** launchd labels are reverse-DNS-ish tokens; reject anything shell/launchctl-hostile. */
export function isValidLaunchLabel(label: unknown): label is string {
  return typeof label === 'string' && LAUNCH_LABEL_RE.test(label)
}

/**
 * Validate a startup-item path coming from the renderer: must be a .plist
 * (optionally .plist.disabled) directly inside an allowed Launch* directory.
 * Returns the resolved path or throws.
 */
export function validateStartupPath(itemPath: unknown): string {
  if (typeof itemPath !== 'string' || itemPath.trim() === '') {
    throw new Error('Некорректный путь элемента автозагрузки')
  }
  const resolved = path.resolve(itemPath)
  const base = path.basename(resolved)
  // Strict filename charset: real launch plists are label-like names.
  // This also keeps any downstream AppleScript/shell usage injection-proof.
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.plist(\.disabled)?$/.test(base)) {
    throw new Error('Элемент автозагрузки должен быть .plist файлом с корректным именем')
  }
  const dir = path.dirname(resolved)
  const allowed = STARTUP_ALLOWED_DIRS.some((d) => path.resolve(d) === dir)
  if (!allowed) {
    throw new Error(`Путь вне разрешённых каталогов автозагрузки: ${itemPath}`)
  }
  return resolved
}

function guiDomain(): string {
  const uid = process.getuid ? process.getuid() : 501
  return `gui/${uid}`
}

/** Load a plist with modern bootstrap, falling back to legacy `launchctl load`. No shell involved. */
async function launchctlLoad(plistPath: string): Promise<void> {
  try {
    await execFileAsync('launchctl', ['bootstrap', guiDomain(), plistPath])
  } catch {
    await execFileAsync('launchctl', ['load', plistPath]).catch(() => {})
  }
}

/** Unload by label (modern) or by plist path (legacy). No shell involved. */
async function launchctlUnload(plistPath: string, label?: string): Promise<void> {
  if (label && isValidLaunchLabel(label)) {
    try {
      await execFileAsync('launchctl', ['bootout', `${guiDomain()}/${label}`])
      return
    } catch {
      // fall through to path-based variants
    }
  }
  try {
    await execFileAsync('launchctl', ['bootout', guiDomain(), plistPath])
  } catch {
    await execFileAsync('launchctl', ['unload', plistPath]).catch(() => {})
  }
}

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
    const { stdout } = await execFileAsync('launchctl', ['list']).catch(() => ({ stdout: '' }))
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
    logger.warn('startup', `launchctl list недоступен: ${(e as Error)?.message || e}`)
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

export async function toggleStartupItem(rawItemPath: string): Promise<{ success: boolean; newPath?: string; error?: string }> {
  try {
    const itemPath = validateStartupPath(rawItemPath)
    const isEnabling = itemPath.endsWith('.disabled')
    let targetPath = itemPath
    let actualPlistPath = itemPath

    if (isEnabling) {
      targetPath = itemPath.replace(/\.disabled$/, '')
      actualPlistPath = targetPath
      await fs.rename(itemPath, targetPath)
      logger.success('startup', `Служба автозагрузки включена: ${path.basename(targetPath)}`)
      
      // Automatically start/load it when enabling
      await launchctlLoad(actualPlistPath).catch(() => {})
    } else {
      targetPath = itemPath + '.disabled'
      actualPlistPath = itemPath

      // Try to unload/bootout before disabling
      try {
        const content = await fs.readFile(itemPath, 'utf8').catch(() => '')
        let fileLabel = path.basename(itemPath).replace(/\.plist$/, '')
        const labelMatch = content.match(/<key>Label<\/key>\s*<string>([^<]+)<\/string>/)
        if (labelMatch) fileLabel = labelMatch[1]

        await launchctlUnload(itemPath, fileLabel)
      } catch {}

      await fs.rename(itemPath, targetPath)
      logger.info('startup', `Служба автозагрузки отключена: ${path.basename(targetPath)}`)
    }
    return { success: true, newPath: targetPath }
  } catch (err: any) {
    logger.error('startup', `Ошибка переключения автозагрузки для ${rawItemPath}: ${err.message}`)
    return { success: false, error: err.message }
  }
}

export async function stopStartupItem(rawItemPath: string, rawLabel: string): Promise<{ success: boolean; error?: string }> {
  try {
    const itemPath = validateStartupPath(rawItemPath)
    if (!isValidLaunchLabel(rawLabel)) {
      return { success: false, error: 'Некорректный Label службы' }
    }
    const label = rawLabel
    await launchctlUnload(itemPath, label)
    logger.success('startup', `Служба остановлена: ${label}`)
    // Invalidate startup cache after change
    scanCache.invalidate(CACHE_KEYS.STARTUP_ITEMS)
    return { success: true }
  } catch (err: any) {
    logger.error('startup', `Ошибка остановки службы ${rawLabel}: ${err.message}`)
    return { success: false, error: err.message }
  }
}

export async function startStartupItem(rawItemPath: string): Promise<{ success: boolean; error?: string }> {
  try {
    const itemPath = validateStartupPath(rawItemPath)
    await launchctlLoad(itemPath)
    logger.success('startup', `Служба запущена: ${path.basename(itemPath)}`)
    // Invalidate startup cache after change
    scanCache.invalidate(CACHE_KEYS.STARTUP_ITEMS)
    return { success: true }
  } catch (err: any) {
    logger.error('startup', `Ошибка запуска службы ${rawItemPath}: ${err.message}`)
    return { success: false, error: err.message }
  }
}


