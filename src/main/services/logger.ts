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
  private writesSinceSizeCheck = 0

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

  private persist(entry: LogEntry): void {
    try {
      const file = this.getLogFilePath()
      if (!file) return
      const line = `${new Date(entry.timestamp).toISOString()} [${entry.level.toUpperCase()}] [${entry.category}] ${entry.message}${entry.details !== undefined ? ' ' + JSON.stringify(entry.details) : ''}\n`
      fs.appendFileSync(file, line, 'utf8')
      this.writesSinceSizeCheck++
      if (this.writesSinceSizeCheck >= 100) {
        this.writesSinceSizeCheck = 0
        try {
          if (fs.statSync(file).size > MAX_LOG_FILE_BYTES) {
            const content = fs.readFileSync(file, 'utf8')
            fs.writeFileSync(file, content.slice(-MAX_LOG_FILE_BYTES / 2), 'utf8')
          }
        } catch {
          // ignore rotation errors
        }
      }
    } catch {
      // File logging is best-effort; in-memory log remains the source of truth for UI.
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
      console.error(prefix, message, sanitizedDetails !== undefined ? sanitizedDetails : '')
    } else if (level === 'warn') {
      console.warn(prefix, message, sanitizedDetails !== undefined ? sanitizedDetails : '')
    } else {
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
