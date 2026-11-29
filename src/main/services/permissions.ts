import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { exec } from 'child_process'
import { promisify } from 'util'
import { logger } from './logger'

const execAsync = promisify(exec)

export interface FullDiskAccessStatus {
  hasFullDiskAccess: boolean
  testedPaths: Array<{
    path: string
    accessible: boolean
    error?: string
  }>
  checkedAt: number
}

/**
 * Checks whether the application currently has Full Disk Access (FDA)
 * by attempting to read macOS TCC-protected paths.
 */
export async function checkFullDiskAccess(): Promise<FullDiskAccessStatus> {
  const home = os.homedir()
  const candidates = [
    path.join(home, 'Library/Safari/Bookmarks.plist'),
    path.join(home, 'Library/Suggestions'),
    path.join(home, 'Downloads'),
    path.join(home, 'Documents'),
    path.join(home, 'Library/PersonalizationPortrait'),
    '/Library/Application Support/com.apple.TCC/TCC.db'
  ]

  const testedPaths: Array<{ path: string; accessible: boolean; error?: string }> = []
  let anyAccessible = false

  for (const itemPath of candidates) {
    try {
      if (!fs.existsSync(itemPath)) {
        // If file doesn't exist, try open or readdir to test TCC permission
        try {
          fs.accessSync(itemPath, fs.constants.R_OK)
          testedPaths.push({ path: itemPath, accessible: true })
          anyAccessible = true
        } catch (e: any) {
          if (e.code === 'ENOENT') {
            // Not existing is neutral, but doesn't prove FDA
            testedPaths.push({ path: itemPath, accessible: false, error: 'ENOENT' })
          } else {
            testedPaths.push({ path: itemPath, accessible: false, error: e.code || e.message })
          }
        }
        continue
      }

      const stat = fs.statSync(itemPath)
      if (stat.isDirectory()) {
        fs.readdirSync(itemPath)
        testedPaths.push({ path: itemPath, accessible: true })
        anyAccessible = true
      } else {
        const fd = fs.openSync(itemPath, 'r')
        fs.closeSync(fd)
        testedPaths.push({ path: itemPath, accessible: true })
        anyAccessible = true
      }
    } catch (err: any) {
      testedPaths.push({
        path: itemPath,
        accessible: false,
        error: err.code || err.message
      })
    }
  }

  const result: FullDiskAccessStatus = {
    hasFullDiskAccess: anyAccessible,
    testedPaths,
    checkedAt: Date.now()
  }

  if (anyAccessible) {
    logger.success('system', 'Проверка прав Full Disk Access: Доступ предоставлен (TCC разрешен)')
  } else {
    logger.warn('system', 'Проверка прав Full Disk Access: Ограниченный доступ (TCC блокирует системные каталоги)')
  }

  return result
}

/**
 * Opens macOS System Settings directly to Privacy & Security -> Full Disk Access
 */
export async function openFullDiskAccessSettings(): Promise<{ success: boolean; message: string }> {
  logger.info('system', 'Открытие системных настроек: Конфиденциальность -> Полный доступ к диску...')
  try {
    // macOS Ventura / Sonoma / Sequoia URL
    await execAsync('open "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"')
    return { success: true, message: 'Настройки безопасности macOS успешно открыты' }
  } catch (error: any) {
    logger.error('system', `Не удалось открыть настройки безопасности: ${error.message}`)
    return { success: false, message: error.message || 'Ошибка открытия настроек' }
  }
}
