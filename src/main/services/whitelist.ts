import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { app } from 'electron'
import { logger } from './logger'
import { isPathWhitelistedPath } from './pathSafety'

export { isPathWhitelistedPath }

/** True when targetPath (or a parent of it) is in the user's whitelist. */
export async function isPathWhitelisted(targetPath: string): Promise<boolean> {
  const list = await getWhitelist()
  return isPathWhitelistedPath(targetPath, list)
}

function getWhitelistFilePath(): string {
  try {
    const userData = app.getPath('userData')
    return path.join(userData, 'whitelist.json')
  } catch {
    return path.join(os.homedir(), '.macfreespace_whitelist.json')
  }
}

export async function getWhitelist(): Promise<string[]> {
  const filePath = getWhitelistFilePath()
  try {
    const data = await fs.readFile(filePath, 'utf8')
    return JSON.parse(data)
  } catch {
    return []
  }
}

export async function addToWhitelist(targetPath: string): Promise<string[]> {
  const list = await getWhitelist()
  if (!list.includes(targetPath)) {
    list.push(targetPath)
    const filePath = getWhitelistFilePath()
    await fs.writeFile(filePath, JSON.stringify(list, null, 2), 'utf8')
    logger.success('whitelist', `Путь добавлен в белый список: ${targetPath}`)
  }
  return list
}

export async function removeFromWhitelist(targetPath: string): Promise<string[]> {
  let list = await getWhitelist()
  list = list.filter(p => p !== targetPath)
  const filePath = getWhitelistFilePath()
  await fs.writeFile(filePath, JSON.stringify(list, null, 2), 'utf8')
  logger.info('whitelist', `Путь удален из белого списка: ${targetPath}`)
  return list
}

