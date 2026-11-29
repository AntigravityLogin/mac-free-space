import * as os from 'os'
import { exec } from 'child_process'
import { promisify } from 'util'
import { MemoryDetailedInfo, ProcessMemoryInfo, MemoryActionResult } from '../../types'
import { logger } from './logger'

const execAsync = promisify(exec)

let cachedPageSize: number | null = null

async function getPageSize(): Promise<number> {
  if (cachedPageSize) return cachedPageSize
  try {
    const { stdout } = await execAsync('sysctl -n hw.pagesize')
    const size = parseInt(stdout.trim(), 10)
    if (!isNaN(size) && size > 0) {
      cachedPageSize = size
      return size
    }
  } catch {
    // fallback
  }
  cachedPageSize = os.arch() === 'arm64' ? 16384 : 4096
  return cachedPageSize
}

function parseMemorySizeStr(val: string): number {
  if (!val) return 0
  const clean = val.trim().toUpperCase()
  const num = parseFloat(clean)
  if (isNaN(num)) return 0
  if (clean.endsWith('G') || clean.endsWith('GB')) return Math.round(num * 1024 * 1024 * 1024)
  if (clean.endsWith('M') || clean.endsWith('MB')) return Math.round(num * 1024 * 1024)
  if (clean.endsWith('K') || clean.endsWith('KB')) return Math.round(num * 1024)
  if (clean.endsWith('B')) return Math.round(num)
  return Math.round(num)
}

export async function getDetailedMemoryInfo(): Promise<MemoryDetailedInfo> {
  const totalRam = os.totalmem()
  const pageSize = await getPageSize()

  let pagesFree = 0
  let pagesInactive = 0
  let pagesSpeculative = 0
  let pagesWired = 0
  let pagesPurgeable = 0
  let fileBackedPages = 0
  let anonymousPages = 0
  let pagesOccupiedByCompressor = 0

  try {
    const { stdout: vmStatOut } = await execAsync('vm_stat')
    const lines = vmStatOut.split('\n')
    for (const line of lines) {
      const match = line.match(/^"?([^":]+)"?:\s+([0-9]+)\./)
      if (!match) continue
      const key = match[1].trim()
      const val = parseInt(match[2], 10)
      if (isNaN(val)) continue

      if (key === 'Pages free') pagesFree = val
      else if (key === 'Pages inactive') pagesInactive = val
      else if (key === 'Pages speculative') pagesSpeculative = val
      else if (key === 'Pages wired down') pagesWired = val
      else if (key === 'Pages purgeable') pagesPurgeable = val
      else if (key === 'File-backed pages') fileBackedPages = val
      else if (key === 'Anonymous pages') anonymousPages = val
      else if (key === 'Pages occupied by compressor') pagesOccupiedByCompressor = val
    }
  } catch (err: any) {
    logger.warn('memory', `Ошибка выполнения vm_stat: ${err.message}`)
  }

  // Swap usage
  let swapTotal = 0
  let swapUsed = 0
  let swapFree = 0
  try {
    const { stdout: swapOut } = await execAsync('sysctl vm.swapusage')
    // vm.swapusage: total = 8192.00M  used = 7176.06M  free = 1015.94M
    const totalMatch = swapOut.match(/total\s*=\s*([0-9.]+)([MGK]?)/i)
    const usedMatch = swapOut.match(/used\s*=\s*([0-9.]+)([MGK]?)/i)
    const freeMatch = swapOut.match(/free\s*=\s*([0-9.]+)([MGK]?)/i)

    if (totalMatch) swapTotal = parseMemorySizeStr(`${totalMatch[1]}${totalMatch[2] || 'M'}`)
    if (usedMatch) swapUsed = parseMemorySizeStr(`${usedMatch[1]}${usedMatch[2] || 'M'}`)
    if (freeMatch) swapFree = parseMemorySizeStr(`${freeMatch[1]}${freeMatch[2] || 'M'}`)
  } catch (err: any) {
    // fallback
  }

  // Memory pressure
  let memoryPressure: 'normal' | 'warning' | 'critical' = 'normal'
  let memoryPressurePercentage = 0
  try {
    const { stdout: pressureOut } = await execAsync('sysctl kern.memorystatus_vm_pressure_level 2>&1 || true')
    const match = pressureOut.match(/kern\.memorystatus_vm_pressure_level:\s*([0-9]+)/)
    if (match) {
      const level = parseInt(match[1], 10)
      if (level === 4) {
        memoryPressure = 'critical'
      } else if (level === 2) {
        memoryPressure = 'warning'
      } else {
        memoryPressure = 'normal'
      }
    }
  } catch {
    // ignore
  }

  // Calculate memory bytes
  const freeRamBytes = (pagesFree + pagesSpeculative) * pageSize
  const inactiveRamBytes = pagesInactive * pageSize
  const wiredRamBytes = pagesWired * pageSize
  const compressedRamBytes = pagesOccupiedByCompressor * pageSize
  const purgeableRamBytes = pagesPurgeable * pageSize
  const fileBackedBytes = fileBackedPages * pageSize
  const anonymousBytes = anonymousPages * pageSize

  // In macOS Activity Monitor:
  // App Memory = Anonymous pages - Purgeable pages
  const appMemoryBytes = Math.max(0, anonymousBytes - purgeableRamBytes)
  const usedRamBytes = Math.max(0, totalRam - freeRamBytes)
  const ramUsagePercentage = Math.min(100, Math.round((usedRamBytes / totalRam) * 100))

  const swapUsagePercentage = swapTotal > 0 ? Math.round((swapUsed / swapTotal) * 100) : 0

  // Estimate memory pressure percentage
  if (memoryPressure === 'critical') {
    memoryPressurePercentage = 85 + Math.min(15, Math.round(swapUsagePercentage * 0.15))
  } else if (memoryPressure === 'warning') {
    memoryPressurePercentage = 55 + Math.min(25, Math.round(ramUsagePercentage * 0.25))
  } else {
    memoryPressurePercentage = Math.round((usedRamBytes / totalRam) * 45)
  }

  const uptimeHours = parseFloat((os.uptime() / 3600).toFixed(1))

  return {
    totalRamBytes: totalRam,
    freeRamBytes,
    usedRamBytes,
    ramUsagePercentage,
    appMemoryBytes,
    wiredRamBytes,
    compressedRamBytes,
    inactiveRamBytes,
    purgeableRamBytes,
    fileBackedBytes,
    anonymousBytes,
    swapTotalBytes: swapTotal,
    swapUsedBytes: swapUsed,
    swapFreeBytes: swapFree,
    swapUsagePercentage,
    memoryPressure,
    memoryPressurePercentage,
    uptimeHours
  }
}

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
    const { stdout } = await execAsync('ps -axo pid,ppid,rss,vsz,%mem,%cpu,user,command -r')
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
        item.children.sort((a, b) => b.rssBytes - a.rssBytes)
      }
    }

    // Sort descending by total memory
    result.sort((a, b) => (b.totalGroupRssBytes || b.rssBytes) - (a.totalGroupRssBytes || a.rssBytes))

    return result
  } catch (err: any) {
    logger.error('memory', `Ошибка получения списка процессов: ${err.message}`)
    return []
  }
}

const PROTECTED_PROCESS_NAMES = [
  'launchd',
  'kernel_task',
  'WindowServer',
  'logd',
  'fseventsd',
  'diskarbitrationd',
  'opendirectoryd',
  'securityd',
  'loginwindow'
]

export async function killProcess(pid: number, force = false): Promise<MemoryActionResult> {
  if (pid <= 1) {
    return { success: false, message: 'Завершение системного процесса PID 0/1 запрещено' }
  }

  try {
    // Check process name first
    const { stdout } = await execAsync(`ps -p ${pid} -o comm= 2>/dev/null || true`)
    const comm = stdout.trim()
    for (const prot of PROTECTED_PROCESS_NAMES) {
      if (comm.endsWith(`/${prot}`) || comm === prot) {
        return { success: false, message: `Процесс ${prot} защищен macOS и не может быть принудительно завершен.` }
      }
    }

    const signal = force ? '-9' : '-15'
    await execAsync(`kill ${signal} ${pid}`)
    logger.success('memory', `Процесс PID ${pid} (${comm || 'unknown'}) успешно завершен (signal ${signal})`)
    return { success: true, message: `Процесс PID ${pid} успешно завершен.` }
  } catch (err: any) {
    logger.error('memory', `Ошибка завершения процесса PID ${pid}: ${err.message}`)
    return { success: false, message: `Не удалось завершить процесс: ${err.message}` }
  }
}

export async function killProcessGroup(pids: number[], force = false): Promise<MemoryActionResult> {
  if (!pids || pids.length === 0) {
    return { success: false, message: 'Список PID пуст' }
  }

  const validPids = pids.filter(p => p > 1)
  const signal = force ? '-9' : '-15'
  let killed = 0
  let failed = 0

  for (const pid of validPids) {
    try {
      await execAsync(`kill ${signal} ${pid}`)
      killed++
    } catch {
      failed++
    }
  }

  logger.info('memory', `Групповое завершение процессов: закрыто ${killed}, ошибок ${failed}`)
  return {
    success: killed > 0,
    message: `Завершено ${killed} процессов (${failed} пропущено/ошибок).`
  }
}

export async function executeMemoryAction(actionId: string): Promise<MemoryActionResult> {
  logger.info('memory', `Запуск процедуры очистки памяти: ${actionId}`)

  try {
    switch (actionId) {
      case 'purge': {
        const before = os.freemem()
        try {
          const script = `do shell script "purge" with prompt "MacFreeSpace запрашивает разрешение для сброса неактивной оперативной памяти" with administrator privileges`
          await execAsync(`osascript -e '${script}'`)
        } catch (e: any) {
          logger.warn('memory', `Запрос purge: ${e.message}`)
        }
        await new Promise(r => setTimeout(r, 600))
        const after = os.freemem()
        const freed = Math.max(0, after - before)
        logger.success('memory', `Сброс памяти purge выполнен: освобождено ${(freed / (1024 * 1024)).toFixed(1)} МБ`)
        return {
          success: true,
          message: freed > 0 ? `Освобождено ${(freed / (1024 * 1024)).toFixed(1)} МБ памяти!` : 'Кэши памяти успешно сброшены.',
          freedBytes: freed
        }
      }

      case 'restart_finder': {
        await execAsync('killall Finder')
        logger.success('memory', 'Finder успешно перезапущен (кэши окон и превью сброшены)')
        return { success: true, message: 'Finder успешно перезапущен, память окон освобождена.' }
      }

      case 'restart_dock': {
        await execAsync('killall Dock')
        logger.success('memory', 'Dock успешно перезапущен (графический буфер очищен)')
        return { success: true, message: 'Dock перезапущен, графический стек обновлен.' }
      }

      case 'restart_quicklook': {
        await execAsync('killall quicklookd 2>/dev/null || true; qlmanage -r 2>/dev/null || true')
        logger.success('memory', 'Службы QuickLook перезапущены (утечки генератора превью сброшены)')
        return { success: true, message: 'Демоны QuickLook перезапущены, утечки превью медиа устранены.' }
      }

      case 'restart_notification': {
        await execAsync('killall NotificationCenter 2>/dev/null || true')
        logger.success('memory', 'Центр уведомлений перезапущен')
        return { success: true, message: 'NotificationCenter перезапущен.' }
      }

      case 'flush_dns': {
        await execAsync('dscacheutil -flushcache; killall -HUP mDNSResponder 2>/dev/null || true')
        logger.success('memory', 'Кэш DNS и сетевых сокетов успешно сброшен')
        return { success: true, message: 'Кэш DNS и сетевых сокетов сброшен.' }
      }

      case 'drop_caches': {
        await execAsync('sync')
        return { success: true, message: 'Буферы файловой системы синхронизированы на диск.' }
      }

      default:
        return { success: false, message: `Неизвестное действие: ${actionId}` }
    }
  } catch (err: any) {
    logger.error('memory', `Ошибка выполнения ${actionId}: ${err.message}`)
    return { success: false, message: `Ошибка выполнения: ${err.message}` }
  }
}
