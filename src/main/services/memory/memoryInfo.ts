import * as os from 'os'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { MemoryDetailedInfo } from '../../../types'
import { logger } from '../logger'

const execFileAsync = promisify(execFile)

let cachedPageSize: number | null = null

async function getPageSize(): Promise<number> {
  if (cachedPageSize) return cachedPageSize
  try {
    const { stdout } = await execFileAsync('sysctl', ['-n', 'hw.pagesize'])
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
    const { stdout: vmStatOut } = await execFileAsync('vm_stat', [])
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
    const { stdout: swapOut } = await execFileAsync('sysctl', ['vm.swapusage'])
    const totalMatch = swapOut.match(/total\s*=\s*([0-9.]+)([MGK]?)/i)
    const usedMatch = swapOut.match(/used\s*=\s*([0-9.]+)([MGK]?)/i)
    const freeMatch = swapOut.match(/free\s*=\s*([0-9.]+)([MGK]?)/i)

    if (totalMatch) swapTotal = parseMemorySizeStr(`${totalMatch[1]}${totalMatch[2] || 'M'}`)
    if (usedMatch) swapUsed = parseMemorySizeStr(`${usedMatch[1]}${usedMatch[2] || 'M'}`)
    if (freeMatch) swapFree = parseMemorySizeStr(`${freeMatch[1]}${freeMatch[2] || 'M'}`)
  } catch (err) {
    logger.warn('memory', `Не удалось прочитать vm.swapusage, swap останется 0 (${(err as Error)?.message || err})`)
  }

  // Memory pressure
  let memoryPressure: 'normal' | 'warning' | 'critical' = 'normal'
  let memoryPressurePercentage = 0
  try {
    const { stdout: pressureOut } = await execFileAsync('sysctl', ['kern.memorystatus_vm_pressure_level'])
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