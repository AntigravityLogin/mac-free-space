import { execFile } from 'child_process'
import { promisify } from 'util'
import { ProcessMemoryInfo } from '../../../types'
import { logger } from '../logger'

const execFileAsync = promisify(execFile)

function detectProcessCategory(
  name: string,
  command: string,
  path: string
): 'app' | 'browser' | 'dev' | 'system' | 'electron' | 'media' | 'other' {
  const lowerCmd = command.toLowerCase()
  const lowerName = name.toLowerCase()
  const lowerPath = path.toLowerCase()

  // Browsers
  if (
    lowerCmd.includes('chrome') ||
    lowerCmd.includes('safari') ||
    lowerCmd.includes('firefox') ||
    lowerCmd.includes('edge') ||
    lowerCmd.includes('arc.app') ||
    lowerCmd.includes('brave') ||
    lowerCmd.includes('opera') ||
    lowerName.includes('safari')
  ) {
    return 'browser'
  }

  // Developer tools & runtimes
  if (
    lowerCmd.includes('node') ||
    lowerCmd.includes('python') ||
    lowerCmd.includes('docker') ||
    lowerCmd.includes('xcode') ||
    lowerCmd.includes('clang') ||
    lowerCmd.includes('git') ||
    lowerCmd.includes('rust') ||
    lowerCmd.includes('golang') ||
    lowerCmd.includes('java') ||
    lowerName.includes('simulator') ||
    lowerName === 'npm' ||
    lowerName === 'yarn' ||
    lowerName === 'pnpm' ||
    lowerName === 'bun'
  ) {
    return 'dev'
  }

  // Electron / Modern desktop apps
  if (
    lowerCmd.includes('electron') ||
    lowerCmd.includes('slack') ||
    lowerCmd.includes('cursor') ||
    lowerCmd.includes('antigravity') ||
    lowerCmd.includes('claude') ||
    lowerCmd.includes('telegram') ||
    lowerCmd.includes('discord') ||
    lowerCmd.includes('notion') ||
    lowerCmd.includes('figma') ||
    lowerCmd.includes('spotify') ||
    lowerCmd.includes('whatsapp')
  ) {
    return 'electron'
  }

  // Media
  if (
    lowerCmd.includes('quicktime') ||
    lowerCmd.includes('photos') ||
    lowerCmd.includes('music') ||
    lowerCmd.includes('vlc') ||
    lowerCmd.includes('iina') ||
    lowerCmd.includes('final cut')
  ) {
    return 'media'
  }

  // System processes & daemons
  if (
    lowerPath.startsWith('/system/') ||
    lowerPath.startsWith('/usr/libexec') ||
    lowerPath.startsWith('/usr/sbin') ||
    lowerPath.startsWith('/sbin') ||
    lowerCmd.includes('windowserver') ||
    lowerCmd.includes('kernel_task') ||
    lowerCmd.includes('launchd') ||
    lowerCmd.includes('coreaudiod') ||
    lowerCmd.includes('bluetoothd') ||
    lowerCmd.includes('logd') ||
    lowerCmd.includes('mds')
  ) {
    return 'system'
  }

  if (lowerPath.includes('.app/')) {
    return 'app'
  }

  return 'other'
}

function extractAppName(command: string): { bundleName: string; cleanName: string; isApp: boolean; appPath: string } {
  // Check if executable starts with path to .app (e.g. /Applications/Google Chrome.app/...)
  const appMatch = command.match(/^(\/[^\n\r]+?\.app)(?:\/|\s|$)/i)
  if (appMatch) {
    const fullAppPath = appMatch[1]
    const parts = fullAppPath.split('/')
    const appFolder = parts[parts.length - 1]
    const rawAppName = appFolder.replace(/\.app$/i, '')
    return {
      bundleName: rawAppName,
      cleanName: rawAppName,
      isApp: true,
      appPath: fullAppPath
    }
  }

  // Check if there is any .app anywhere in the executable path before flags
  const firstTokenMatch = command.match(/^(\S+)/)
  const firstToken = firstTokenMatch ? firstTokenMatch[1] : command
  const innerAppMatch = firstToken.match(/^(\/[^\n\r]+?\.app)/i)
  if (innerAppMatch) {
    const fullAppPath = innerAppMatch[1]
    const parts = fullAppPath.split('/')
    const appFolder = parts[parts.length - 1]
    const rawAppName = appFolder.replace(/\.app$/i, '')
    return {
      bundleName: rawAppName,
      cleanName: rawAppName,
      isApp: true,
      appPath: fullAppPath
    }
  }

  // Fallback: extract binary name
  const parts = firstToken.split('/')
  const execName = parts[parts.length - 1] || firstToken
  return {
    bundleName: execName,
    cleanName: execName,
    isApp: false,
    appPath: firstToken
  }
}

export async function getProcessesMemory(): Promise<ProcessMemoryInfo[]> {
  try {
    const { stdout } = await execFileAsync('ps', ['-axo', 'pid,ppid,rss,vsz,%mem,%cpu,user,command', '-r'])
    const lines = stdout.split('\n').filter(Boolean)

    const rawProcesses: ProcessMemoryInfo[] = []

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim()
      if (!line) continue

      // Regex matching: PID PPID RSS VSZ %MEM %CPU USER COMMAND...
      const match = line.match(/^([0-9]+)\s+([0-9]+)\s+([0-9]+)\s+([0-9]+)\s+([0-9.]+)\s+([0-9.]+)\s+(\S+)\s+(.+)$/)
      if (!match) continue

      const pid = parseInt(match[1], 10)
      const ppid = parseInt(match[2], 10)
      const rssKb = parseInt(match[3], 10)
      const vszKb = parseInt(match[4], 10)
      const memPercentage = parseFloat(match[5])
      const cpuPercentage = parseFloat(match[6])
      const user = match[7]
      const command = match[8]

      const rssBytes = rssKb * 1024
      const vszBytes = vszKb * 1024

      // Filter out tiny zero-footprint or terminated processes
      if (rssBytes < 1024 * 1024 && memPercentage === 0) continue

      const { bundleName, cleanName, isApp, appPath } = extractAppName(command)
      const category = detectProcessCategory(cleanName, command, appPath || command)

      // Mark potential leak candidates:
      // > 1.2 GB RSS, or > 12% RAM, or > 700MB for background helper/node/python/webkit processes
      const isLeakWarning =
        rssBytes > 1.2 * 1024 * 1024 * 1024 ||
        memPercentage >= 12 ||
        (category === 'dev' && rssBytes > 700 * 1024 * 1024) ||
        (command.includes('Helper') && rssBytes > 800 * 1024 * 1024)

      rawProcesses.push({
        pid,
        ppid,
        name: cleanName,
        command,
        path: appPath || command.split(' ')[0],
        rssBytes,
        vszBytes,
        memPercentage,
        cpuPercentage,
        user,
        isApp,
        bundleName,
        category,
        isLeakWarning
      })
    }

    // Grouping by application bundle (e.g. Chrome + all Helper processes)
    const groupedMap = new Map<string, ProcessMemoryInfo>()
    const ungrouped: ProcessMemoryInfo[] = []

    for (const proc of rawProcesses) {
      if (proc.isApp && proc.bundleName) {
        const groupKey = `${proc.bundleName.toLowerCase()}_${proc.user}`
        if (!groupedMap.has(groupKey)) {
          groupedMap.set(groupKey, {
            ...proc,
            childProcessCount: 1,
            totalGroupRssBytes: proc.rssBytes,
            children: [proc]
          })
        } else {
          const group = groupedMap.get(groupKey)!
          group.childProcessCount = (group.childProcessCount || 1) + 1
          group.totalGroupRssBytes = (group.totalGroupRssBytes || group.rssBytes) + proc.rssBytes
          group.memPercentage = parseFloat((group.memPercentage + proc.memPercentage).toFixed(1))
          group.cpuPercentage = parseFloat((group.cpuPercentage + proc.cpuPercentage).toFixed(1))
          if (proc.isLeakWarning) group.isLeakWarning = true
          group.children = group.children || []
          group.children.push(proc)
        }
      } else {
        ungrouped.push({
          ...proc,
          totalGroupRssBytes: proc.rssBytes,
          childProcessCount: 1
        })
      }
    }

    const result = [...Array.from(groupedMap.values()), ...ungrouped]

    // Recalculate leak warning for grouped entries based on aggregated memory
    for (const item of result) {
      const effBytes = item.totalGroupRssBytes || item.rssBytes
      if (effBytes > 1.2 * 1024 * 1024 * 1024 || (item.childProcessCount && item.childProcessCount > 10 && effBytes > 800 * 1024 * 1024)) {
        item.isLeakWarning = true
      }
      if (item.children && item.children.length > 1) {
        // Sort children descending
        item.children.sort((a: ProcessMemoryInfo, b: ProcessMemoryInfo) => b.rssBytes - a.rssBytes)
      }
    }

    // Sort descending by total memory
    result.sort((a: ProcessMemoryInfo, b: ProcessMemoryInfo) => (b.totalGroupRssBytes || b.rssBytes) - (a.totalGroupRssBytes || a.rssBytes))

    return result
  } catch (err: any) {
    logger.error('memory', `Ошибка получения списка процессов: ${err.message}`)
    return []
  }
}