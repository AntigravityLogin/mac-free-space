import { Notification } from 'electron'
import { logger } from './logger'

/**
 * Notification service for macOS native notifications
 */
export class NotificationService {
  private static instance: NotificationService | null = null
  private enabled: boolean = true

  private constructor() {}

  static getInstance(): NotificationService {
    if (!NotificationService.instance) {
      NotificationService.instance = new NotificationService()
    }
    return NotificationService.instance
  }

  /**
   * Enable or disable notifications
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled
  }

  /**
   * Check if notifications are enabled
   */
  isEnabled(): boolean {
    return this.enabled
  }

  /**
   * Show a notification
   */
  show(options: {
    title: string
    body: string
    silent?: boolean
    urgency?: 'normal' | 'critical' | 'low'
  }): void {
    if (!this.enabled) return

    try {
      // Ensure we're on macOS
      if (process.platform !== 'darwin') return

      const notification = new Notification({
        title: options.title,
        body: options.body,
        silent: options.silent ?? false,
        urgency: options.urgency ?? 'normal',
        // Set app name for proper grouping in Notification Center
        hasReply: false,
      })

      notification.show()

      // Log the notification
      logger.info('system', `Notification: ${options.title} - ${options.body}`)
    } catch (err: any) {
      logger.warn('system', `Failed to show notification: ${err.message}`)
    }
  }

  /**
   * Show cleanup completion notification
   */
  showCleanupComplete(freedBytes: number, itemCount: number): void {
    const formattedBytes = this.formatBytes(freedBytes)
    this.show({
      title: 'MacFreeSpace',
      body: `Очистка завершена. Освобождено ${formattedBytes} (${itemCount} элементов)`,
      urgency: 'normal',
    })
  }

  /**
   * Show scan completion notification
   */
  showScanComplete(scanType: string, itemCount: number): void {
    this.show({
      title: 'MacFreeSpace',
      body: `Сканирование "${scanType}" завершено. Найдено ${itemCount} элементов`,
      urgency: 'low',
    })
  }

  /**
   * Show error notification
   */
  showError(title: string, message: string): void {
    this.show({
      title: `MacFreeSpace — ${title}`,
      body: message,
      urgency: 'critical',
    })
  }

  /**
   * Show warning notification
   */
  showWarning(title: string, message: string): void {
    this.show({
      title: `MacFreeSpace — ${title}`,
      body: message,
      urgency: 'normal',
    })
  }

  /**
   * Format bytes to human readable string
   */
  private formatBytes(bytes: number, decimals = 1): string {
    if (!+bytes || bytes <= 0) return '0 B'
    const k = 1024
    const dm = decimals < 0 ? 0 : decimals
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`
  }
}

/**
 * Export singleton instance for convenience
 */
export const notificationService = NotificationService.getInstance()