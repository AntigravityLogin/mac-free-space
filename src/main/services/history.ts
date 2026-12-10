import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { app } from 'electron'

export interface CleanupHistoryEntry {
  timestamp: number
  source: string
  freedBytes: number
  itemCount: number
  permanent: boolean
}

const MAX_ENTRIES = 200

function getHistoryFilePath(): string {
  try {
    return path.join(app.getPath('userData'), 'cleanup-history.json')
  } catch {
    return path.join(os.homedir(), '.macfreespace_history.json')
  }
}

export async function getCleanupHistory(): Promise<CleanupHistoryEntry[]> {
  try {
    const data = await fs.readFile(getHistoryFilePath(), 'utf8')
    const parsed = JSON.parse(data)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export async function recordCleanup(entry: Omit<CleanupHistoryEntry, 'timestamp'>): Promise<void> {
  try {
    const history = await getCleanupHistory()
    history.unshift({ ...entry, timestamp: Date.now() })
    const trimmed = history.slice(0, MAX_ENTRIES)
    await fs.writeFile(getHistoryFilePath(), JSON.stringify(trimmed, null, 2), 'utf8')
  } catch {
    // History is best-effort; never fail a cleanup because of it.
  }
}

export async function clearCleanupHistory(): Promise<CleanupHistoryEntry[]> {
  try {
    await fs.writeFile(getHistoryFilePath(), '[]', 'utf8')
  } catch {
    // ignore
  }
  return []
}
