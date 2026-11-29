import { execFile } from 'child_process'
import { promisify } from 'util'
import { dialog, shell } from 'electron'
import { LocalSnapshot } from '../../types'
import { logger } from './logger'

const execFileAsync = promisify(execFile)

export async function listLocalSnapshots(): Promise<LocalSnapshot[]> {
  logger.info('timemachine', 'Запрос списка локальных APFS-снимков Time Machine (tmutil listlocalsnapshots /)...')
  try {
    const { stdout } = await execFileAsync('tmutil', ['listlocalsnapshots', '/'])
    const lines = stdout.trim().split('\n')
    const snapshots: LocalSnapshot[] = []

    for (const line of lines) {
      if (line.includes('com.apple.TimeMachine.')) {
        const id = line.trim()
        const dateMatch = id.match(/com\.apple\.TimeMachine\.([0-9-]+)/)
        const date = dateMatch ? dateMatch[1] : id
        snapshots.push({ id, date })
      }
    }

    logger.success('timemachine', `Найдено локальных APFS-снимков: ${snapshots.length}`)
    return snapshots
  } catch (error: any) {
    logger.warn('timemachine', `Не удалось получить список снимков Time Machine: ${error.message}`)
    return []
  }
}

export async function deleteLocalSnapshot(snapshotDate: string): Promise<{ success: boolean; message: string }> {
  logger.info('timemachine', `Удаление локального APFS-снимка: ${snapshotDate}...`)
  try {
    const { stdout, stderr } = await execFileAsync('tmutil', ['deletelocalsnapshots', snapshotDate])
    logger.success('timemachine', `Локальный снимок ${snapshotDate} успешно удален`)
    return { success: true, message: stdout || stderr || 'Снимок успешно удален' }
  } catch (error: any) {
    logger.error('timemachine', `Ошибка удаления локального снимка ${snapshotDate}: ${error.message}`)
    return { success: false, message: error.message || 'Ошибка удаления снимка' }
  }
}

export async function flushDNS(): Promise<{ success: boolean; message: string }> {
  logger.info('dns', 'Сброс системного кэша DNS (dscacheutil -flushcache)...')
  try {
    await execFileAsync('dscacheutil', ['-flushcache'])
    logger.success('dns', 'Кэш DNS успешно очищен')
    return { success: true, message: 'DNS кэш успешно сброшен' }
  } catch (error: any) {
    logger.error('dns', `Ошибка сброса DNS кэша: ${error.message}`)
    return { success: false, message: error.message || 'Ошибка сброса DNS кэша' }
  }
}

export function revealInFinder(filePath: string): void {
  logger.info('system', `Открытие объекта в Finder: ${filePath}`)
  shell.showItemInFolder(filePath)
}

export async function openDirectoryPicker(): Promise<string | null> {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory', 'createDirectory']
  })
  if (result.canceled || result.filePaths.length === 0) {
    return null
  }
  logger.info('system', `Пользователь выбрал папку: ${result.filePaths[0]}`)
  return result.filePaths[0]
}

