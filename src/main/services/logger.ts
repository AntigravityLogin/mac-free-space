import { BrowserWindow, app } from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'
import { LogEntry, LogLevel, LogCategory } from '../../types'

const MAX_LOG_FILE_BYTES = 2 * 1024 * 1024

class LoggerService {
  private logs: LogEntry[] = []
  private readonly maxLogs = 5000
  private logFilePath: string | null = null
  private pendingLines: string[] = []
  private flushTimer: ReturnType<typeof setTimeout> | null = null

  private getLogFilePath(): string | null {
    if (this.logFilePath) return this.logFilePath
    try {
      const dir = path.join(app.getPath('userData'), 'logs')
      fs.mkdirSync(dir, { recursive: true })
      this.logFilePath = path.join(dir, 'macfreespace.log')
      return this.logFilePath
    } catch {
      try {
        const dir = path.join(os.homedir(), '.macfreespace', 'logs')
        fs.mkdirSync(dir, { recursive: true })
        this.logFilePath = path.join(dir, 'macfreespace.log')
        return this.logFilePath
      } catch {
        return null
      }
    }
  }

  /** Queue a line for async batched append (never blocks the main thread). */
  private persist(entry: LogEntry): void {
    // Skip file IO under tests to avoid writing to the real userData dir.
    if (process.env.VITEST || process.env.NODE_ENV === 'test') return
    try {
      const line = `${new Date(entry.timestamp).toISOString()} [${entry.level.toUpperCase()}] [${entry.category}] ${entry.message}${entry.details !== undefined ? ' ' + JSON.stringify(entry.details) : ''}\n`
      this.pendingLines.push(line)
      if (!this.flushTimer) {
        this.flushTimer = setTimeout(() => void this.flush(), 250)
        this.flushTimer.unref?.()
      }
    } catch {
      // File logging is best-effort; in-memory log remains the source of truth for UI.
    }
  }

  private async flush(): Promise<void> {
    this.flushTimer = null
    const lines = this.pendingLines.splice(0, this.pendingLines.length)
    if (lines.length === 0) return
    try {
      const file = this.getLogFilePath()
      if (!file) return
      await fs.promises.appendFile(file, lines.join(''), 'utf8')
      const stat = await fs.promises.stat(file).catch(() => null)
      if (stat && stat.size > MAX_LOG_FILE_BYTES) {
        const content = await fs.promises.readFile(file, 'utf8')
        const tail = content.slice(-Math.floor(MAX_LOG_FILE_BYTES / 2))
        // Drop the partial first line left by slicing mid-record.
        const nl = tail.indexOf('\n')
        await fs.promises.writeFile(file, nl >= 0 ? tail.slice(nl + 1) : tail, 'utf8')
      }
    } catch {
      // ignore: file logging is best-effort
    }
  }

  /** Flush pending lines synchronously-best-effort on shutdown. */
  public flushSync(): void {
    if (this.pendingLines.length === 0) return
    try {
      const file = this.getLogFilePath()
      if (!file) return
      fs.appendFileSync(file, this.pendingLines.splice(0).join(''), 'utf8')
    } catch {
      // ignore
    }
  }

  public add(level: LogLevel, category: LogCategory, message: string, details?: any): LogEntry {
    let sanitizedDetails = undefined
    if (details !== undefined && details !== null) {
      try {
        if (details instanceof Error) {
          sanitizedDetails = { message: details.message, stack: details.stack }
        } else if (typeof details === 'object') {
          sanitizedDetails = JSON.parse(JSON.stringify(details))
        } else {
          sanitizedDetails = details
        }
      } catch {
        sanitizedDetails = String(details)
      }
    }

    const entry: LogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      level,
      category,
      message,
      details: sanitizedDetails
    }

    this.logs.push(entry)
    if (this.logs.length > this.maxLogs) {
      this.logs.shift()
    }
    this.persist(entry)

    // Print to terminal console
    const timeStr = new Date(entry.timestamp).toLocaleTimeString()
    const prefix = `[${timeStr}] [${level.toUpperCase()}] [${category}]`
    if (level === 'error') {
      // eslint-disable-next-line no-console -- terminal mirror of the structured log
      console.error(prefix, message, sanitizedDetails !== undefined ? sanitizedDetails : '')
    } else if (level === 'warn') {
      // eslint-disable-next-line no-console -- terminal mirror of the structured log
      console.warn(prefix, message, sanitizedDetails !== undefined ? sanitizedDetails : '')
    } else {
      // eslint-disable-next-line no-console -- terminal mirror of the structured log
      console.log(prefix, message, sanitizedDetails !== undefined ? sanitizedDetails : '')
    }

    // Broadcast in real-time to all open windows
    try {
      const windows = BrowserWindow.getAllWindows()
      for (const win of windows) {
        if (!win.isDestroyed()) {
          win.webContents.send('log:entry', entry)
        }
      }
    } catch {
      // Ignore if windows are not ready
    }

    return entry
  }

  public info(category: LogCategory, message: string, details?: any): LogEntry {
    return this.add('info', category, message, details)
  }

  public success(category: LogCategory, message: string, details?: any): LogEntry {
    return this.add('success', category, message, details)
  }

  public warn(category: LogCategory, message: string, details?: any): LogEntry {
    return this.add('warn', category, message, details)
  }

  public error(category: LogCategory, message: string, details?: any): LogEntry {
    return this.add('error', category, message, details)
  }

  public debug(category: LogCategory, message: string, details?: any): LogEntry {
    return this.add('info', category, `[DEBUG] ${message}`, details)
  }

  public getLogs(): LogEntry[] {
    return [...this.logs]
  }

  public clearLogs(): void {
    this.logs = []
    this.info('system', 'Журнал событий очищен пользователем')
  }
}

export const logger = new LoggerService()
