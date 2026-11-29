import * as os from 'os'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { SystemMetrics, PurgeRamResult } from '../../types'
import { logger } from './logger'

const execFileAsync = promisify(execFile)

export function getSystemMetrics(): SystemMetrics {
  const totalRam = os.totalmem()
  const freeRam = os.freemem()
  const usedRam = totalRam - freeRam
  const ramUsagePercentage = Math.round((usedRam / totalRam) * 100)

  const cpus = os.cpus()
  const cpuModel = cpus[0]?.model || 'Apple Silicon / Intel Core'
  const cpuCores = cpus.length

  // Calculate approximate CPU usage based on loadavg
  const loadAvg1m = os.loadavg()[0]
  const cpuUsagePercentage = Math.min(100, Math.round((loadAvg1m / cpuCores) * 100))

  const uptimeHours = parseFloat((os.uptime() / 3600).toFixed(1))

  return {
    cpuUsagePercentage,
    cpuCores,
    cpuModel,
    totalRamBytes: totalRam,
    freeRamBytes: freeRam,
    usedRamBytes: usedRam,
    ramUsagePercentage,
    uptimeHours
  }
}

export async function purgeMemory(): Promise<PurgeRamResult> {
  logger.info('system', 'Запущен сброс оперативной памяти (purge RAM)...')
  const totalRam = os.totalmem()
  const beforeFree = os.freemem()
  const beforeUsed = totalRam - beforeFree
  const beforePercentage = Math.round((beforeUsed / totalRam) * 100)

  try {
    // Use execFileAsync with osascript arguments array to avoid shell injection
    await execFileAsync('osascript', ['-e', 'do shell script "purge" with prompt "MacFreeSpace запрашивает разрешение для сброса неактивной оперативной памяти" with administrator privileges'])
  } catch (err: any) {
    logger.warn('system', `Запрос purge завершился: ${err.message}`)
  }

  // Allow system 500ms to settle memory tables
  await new Promise(resolve => setTimeout(resolve, 500))

  const afterFree = os.freemem()
  const afterUsed = totalRam - afterFree
  const afterPercentage = Math.round((afterUsed / totalRam) * 100)
  const freedBytes = Math.max(0, afterFree - beforeFree)

  const result: PurgeRamResult = {
    freedBytes,
    beforeUsedBytes: beforeUsed,
    afterUsedBytes: afterUsed,
    beforePercentage,
    afterPercentage
  }

  logger.success('system', `Сброс памяти завершен: освобождено ${(freedBytes / (1024 * 1024)).toFixed(1)} МБ ОЗУ (${beforePercentage}% -> ${afterPercentage}%)`, result)

  return result
}

export async function rebuildSpotlightIndex(): Promise<{ success: boolean; message: string }> {
  logger.info('system', 'Запуск переиндексации Spotlight (mdutil)...')
  try {
    // Attempt with administrator privileges using macOS native auth prompt
    // Use execFileAsync to avoid shell injection
    await execFileAsync('osascript', ['-e', 'do shell script "mdutil -E /" with prompt "MacFreeSpace запрашивает разрешение для переиндексации Spotlight" with administrator privileges'])
    logger.success('system', 'Переиндексация Spotlight успешно запущена для всего накопителя (mdutil -E /)')
    return { success: true, message: 'Индексация диска успешно запущена!' }
  } catch (err: any) {
    if (err.message && (err.message.includes('User canceled') || err.message.includes('-128'))) {
      logger.warn('system', 'Переиндексация Spotlight отменена пользователем в диалоге macOS')
      return { success: false, message: 'Действие отменено пользователем.' }
    }

    // Fallback: attempt to reindex user home directory without root
    try {
      const home = os.homedir()
      await execFileAsync('mdutil', ['-E', home])
      logger.success('system', `Переиндексация Spotlight запущена для домашнего каталога (${home})`)
      return { success: true, message: 'Переиндексация домашней папки запущена.' }
    } catch (fallbackErr: any) {
      logger.error('system', `Не удалось запустить переиндексацию Spotlight: ${fallbackErr.message}`)
      return { success: false, message: 'Требуются права администратора macOS.' }
    }
  }
}

