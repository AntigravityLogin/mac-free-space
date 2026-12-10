import { app, BrowserWindow, shell, Tray, Menu, nativeImage, Notification } from 'electron'
import * as path from 'path'
import { fileURLToPath } from 'url'
import { registerIpcHandlers } from './ipc'
import { getDiskUsage } from './services/disk'
import { getSystemMetrics } from './services/sysMetrics'
import { formatBytes } from '../renderer/utils/format'
import { logger } from './services/logger'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

if (process.platform === 'darwin' && app) app.setName('MacFreeSpace')

let win: BrowserWindow | null = null
let tray: Tray | null = null
let trayInterval: ReturnType<typeof setInterval> | null = null
let lastLowDiskNoticeAt = 0

function liveWindow(): BrowserWindow | null {
  return win && !win.isDestroyed() ? win : null
}

function focusOrCreateWindow(navigateTab?: string): void {
  const w = liveWindow()
  if (w) {
    if (!w.isVisible()) w.show()
    w.focus()
    if (navigateTab) w.webContents.send('navigate-tab', navigateTab)
  } else {
    void createWindow().then(() => {
      if (navigateTab) liveWindow()?.webContents.send('navigate-tab', navigateTab)
    })
  }
}

// Register IPC handlers
registerIpcHandlers()
logger.info('system', `Инициализация MacFreeSpace v${app.getVersion()}. Регистрация IPC-обработчиков...`)

// Single built preload: dist-electron/preload/index.cjs (../preload relative to main bundle)
function getPreloadPath(): string {
  return path.join(__dirname, '../preload/index.cjs')
}

const url = process.env.VITE_DEV_SERVER_URL
const indexHtml = path.join(__dirname, '../../dist/index.html')

async function createWindow() {
  const preload = getPreloadPath()

  win = new BrowserWindow({
    title: 'MacFreeSpace',
    width: 1100,
    height: 760,
    minWidth: 920,
    minHeight: 620,
    titleBarStyle: 'hiddenInset',
    vibrancy: 'under-window',
    visualEffectState: 'active',
    backgroundColor: '#18181b',
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    }
  })

  win.on('closed', () => {
    win = null
  })

  // Forward renderer console logs to terminal
  win.webContents.on('console-message', (details) => {
    const { level, message, lineNumber, sourceId } = details as unknown as {
      level: string
      message: string
      lineNumber: number
      sourceId: string
    }
    // eslint-disable-next-line no-console -- dev terminal forwarding
    console.log(`[Renderer ${level}]: ${message} (${sourceId}:${lineNumber})`)
  })

  if (url) {
    await win.loadURL(url)
    logger.info('system', `Главное окно загружено по адресу разработки: ${url}`)
  } else {
    await win.loadFile(indexHtml)
    logger.info('system', 'Главное окно загружено из собранного файла dist/index.html')
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https:')) {
      logger.info('system', `Открытие внешней ссылки в браузере: ${url}`)
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  // Block navigating the app window away from our own UI
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const isDevUrl = !!url && targetUrl.startsWith(url)
    const isFile = targetUrl.startsWith('file://')
    if (!isDevUrl && !isFile) {
      event.preventDefault()
    }
  })
}

// Setup Menu Bar Tray
async function setupTray() {
  try {
    // 16x16 1-bit transparent template icon
    const icon = nativeImage.createEmpty()
    tray = new Tray(icon)
    tray.setToolTip('MacFreeSpace — Монитор диска и памяти')
    logger.info('system', 'Виджет строки меню macOS (Menu Bar Tray) успешно инициализирован')


    const updateTrayMenu = async () => {
      try {
        const disk = await getDiskUsage()
        const metrics = getSystemMetrics()

        if (process.platform === 'darwin') {
          tray?.setTitle(` 💿 ${disk.usedPercentage}% `)
        }

        // Low-space heads-up at most once a day (no auto-cleanup, ever)
        if (disk.usedPercentage >= 92 && Date.now() - lastLowDiskNoticeAt > 24 * 60 * 60 * 1000) {
          lastLowDiskNoticeAt = Date.now()
          try {
            if (Notification.isSupported()) {
              new Notification({
                title: 'MacFreeSpace: мало свободного места',
                body: `Занято ${disk.usedPercentage}% диска — свободно ${formatBytes(disk.freeBytes)}.`,
              }).show()
            }
          } catch {
            // ignore
          }
        }

        const contextMenu = Menu.buildFromTemplate([
          { label: `MacFreeSpace v${app.getVersion()}`, enabled: false },
          { type: 'separator' },
          { label: `Диск: ${formatBytes(disk.freeBytes)} свободно (${disk.usedPercentage}% занято)`, enabled: false },
          { label: `ОЗУ: ${metrics.ramUsagePercentage}% занято (${formatBytes(metrics.freeRamBytes)} свободно)`, enabled: false },
          { label: `Процессор: ${metrics.cpuUsagePercentage}% загрузка`, enabled: false },
          { type: 'separator' },
          {
            label: 'Открыть главное окно',
            click: () => focusOrCreateWindow()
          },
          {
            label: 'Быстрая очистка кэшей',
            click: () => focusOrCreateWindow('smart-clean')
          },
          { type: 'separator' },
          { label: 'Завершить', click: () => app.quit() }
        ])

        tray?.setContextMenu(contextMenu)
      } catch {
        // Ignore
      }
    }

    await updateTrayMenu()
    // Periodic update every 30 seconds
    trayInterval = setInterval(updateTrayMenu, 30000)

    tray.on('click', () => focusOrCreateWindow())
  } catch (err) {
    logger.error('system', '[Main] Tray creation error', err)
  }
}

// Single instance: a second launch just focuses the existing window
const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => focusOrCreateWindow())

  app.whenReady().then(async () => {
    await createWindow()
    setupTray()

    // Silent update check for packaged builds (GitHub Releases publisher).
    // Downloads in background; Electron prompts via the standard updater
    // flow on next restart — never force-restarts while scanning/cleaning.
    if (app.isPackaged) {
      setTimeout(() => {
        import('electron-updater')
          .then(({ autoUpdater }) => {
            autoUpdater.logger = null
            return autoUpdater.checkForUpdates()
          })
          .then((res: any) => {
            if (res?.updateInfo && res.updateInfo.version !== app.getVersion()) {
              logger.info('system', `Доступно обновление: ${res.updateInfo.version}`)
            }
          })
          .catch((err: any) => {
            logger.warn('system', `Проверка обновлений не удалась: ${err?.message || err}`)
          })
      }, 8000)
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  app.on('activate', () => {
    focusOrCreateWindow()
  })

  app.on('before-quit', () => {
    logger.flushSync()
    if (trayInterval) {
      clearInterval(trayInterval)
      trayInterval = null
    }
    tray?.destroy()
    tray = null
  })
}
