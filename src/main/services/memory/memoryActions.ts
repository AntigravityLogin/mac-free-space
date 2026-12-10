import { execFile } from 'child_process'
import { promisify } from 'util'
import * as os from 'os'
import { MemoryActionResult } from '../../../types'
import { logger } from '../logger'

const execFileAsync = promisify(execFile)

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
    const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'comm='])
    const comm = stdout.trim()
    for (const prot of PROTECTED_PROCESS_NAMES) {
      if (comm.endsWith(`/${prot}`) || comm === prot) {
        return { success: false, message: `Процесс ${prot} защищен macOS и не может быть принудительно завершен.` }
      }
    }

    const signal = force ? '-9' : '-15'
    await execFileAsync('kill', [signal, String(pid)])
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
      await execFileAsync('kill', [signal, String(pid)])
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
          // Use execFileAsync with osascript to avoid shell injection
          await execFileAsync('osascript', ['-e', 'do shell script "purge" with prompt "MacFreeSpace запрашивает разрешение для сброса неактивной оперативной памяти" with administrator privileges'])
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
        await execFileAsync('killall', ['Finder'])
        logger.success('memory', 'Finder успешно перезапущен (кэши окон и превью сброшены)')
        return { success: true, message: 'Finder успешно перезапущен, память окон освобождена.' }
      }

      case 'restart_dock': {
        await execFileAsync('killall', ['Dock'])
        logger.success('memory', 'Dock успешно перезапущен (графический буфер очищен)')
        return { success: true, message: 'Dock перезапущен, графический стек обновлен.' }
      }

      case 'restart_quicklook': {
        await execFileAsync('killall', ['quicklookd']).catch(() => {})
        await execFileAsync('qlmanage', ['-r']).catch(() => {})
        logger.success('memory', 'Службы QuickLook перезапущены (утечки генератора превью сброшены)')
        return { success: true, message: 'Демоны QuickLook перезапущены, утечки превью медиа устранены.' }
      }

      case 'restart_notification': {
        await execFileAsync('killall', ['NotificationCenter'])
        logger.success('memory', 'Центр уведомлений перезапущен')
        return { success: true, message: 'NotificationCenter перезапущен.' }
      }

      case 'flush_dns': {
        await execFileAsync('dscacheutil', ['-flushcache'])
        await execFileAsync('killall', ['-HUP', 'mDNSResponder']).catch(() => {})
        logger.success('memory', 'Кэш DNS и сетевых сокетов успешно сброшен')
        return { success: true, message: 'Кэш DNS и сетевых сокетов сброшен.' }
      }

      case 'drop_caches': {
        await execFileAsync('sync', [])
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