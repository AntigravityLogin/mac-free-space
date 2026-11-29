import { BrowserWindow } from 'electron'
import { LogEntry, LogLevel, LogCategory } from '../../types'

class LoggerService {
  private logs: LogEntry[] = []
  private readonly maxLogs = 5000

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
