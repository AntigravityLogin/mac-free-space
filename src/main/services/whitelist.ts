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

// In-memory copy, refreshed from disk at most once per second and on every
// mutation. isPathWhitelisted() runs per-path in cleanup loops, so reading
// and JSON-parsing the file for every item was wasteful.
let cachedList: string[] | null = null
let cachedAt = 0
const CACHE_TTL_MS = 1000

async function loadWhitelistFromDisk(): Promise<string[]> {
  const filePath = getWhitelistFilePath()
  try {
    const data = await fs.readFile(filePath, 'utf8')
    const parsed = JSON.parse(data)
    return Array.isArray(parsed) ? parsed.filter((p) => typeof p === 'string') : []
  } catch {
    return []
  }
}

async function persistWhitelist(list: string[]): Promise<void> {
  const filePath = getWhitelistFilePath()
  await fs.writeFile(filePath, JSON.stringify(list, null, 2), 'utf8')
  cachedList = [...list]
  cachedAt = Date.now()
}

export async function getWhitelist(): Promise<string[]> {
  if (cachedList && Date.now() - cachedAt < CACHE_TTL_MS) {
    return [...cachedList]
  }
  cachedList = await loadWhitelistFromDisk()
  cachedAt = Date.now()
  return [...cachedList]
}

export async function addToWhitelist(targetPath: string): Promise<string[]> {
  const list = await getWhitelist()
  if (!list.includes(targetPath)) {
    list.push(targetPath)
    await persistWhitelist(list)
    logger.success('whitelist', `Путь добавлен в белый список: ${targetPath}`)
  }
  return list
}

export async function removeFromWhitelist(targetPath: string): Promise<string[]> {
  const current = await getWhitelist()
  const list = current.filter(p => p !== targetPath)
  await persistWhitelist(list)
  logger.info('whitelist', `Путь удален из белого списка: ${targetPath}`)
  return list
}

