import { app, BrowserWindow, shell, Tray, Menu, nativeImage } from 'electron'
import * as path from 'path'
import * as fs from 'fs'
import { fileURLToPath } from 'url'
import { registerIpcHandlers } from './ipc'
import { getDiskUsage } from './services/disk'
import { getSystemMetrics } from './services/sysMetrics'
import { formatBytes } from '../renderer/utils/format'
import { logger } from './services/logger'
import { initializeContainer } from './container'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

if (process.platform === 'darwin' && app) app.setName('MacFreeSpace')

let win: BrowserWindow | null = null
let tray: Tray | null = null

// Initialize DI container
initializeContainer()
logger.info('system', 'DI Container initialized')

// Register IPC handlers
registerIpcHandlers()
logger.info('system', 'Инициализация MacFreeSpace v0.10.9. Регистрация IPC-обработчиков...')


// Robust path discovery for preload script
function getPreloadPath(): string {
  const root = app.getAppPath()
  const candidates = [
    path.join(root, 'src/preload.cjs'),
    path.join(root, 'dist-electron/preload.cjs'),
    path.join(__dirname, '../preload/index.cjs'),
    path.join(root, 'dist-electron/main/index.cjs')
  ]
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c
    }
  }
  return path.join(root, 'src/preload.cjs')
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
      contextIsolation: true
    }
  })

  // Forward renderer console logs to terminal
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[Renderer ${level}]: ${message} (${sourceId}:${line})`)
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

        const contextMenu = Menu.buildFromTemplate([
          { label: 'MacFreeSpace v0.4.0', enabled: false },
          { type: 'separator' },
          { label: `Диск: ${formatBytes(disk.freeBytes)} свободно (${disk.usedPercentage}% занято)`, enabled: false },
          { label: `ОЗУ: ${metrics.ramUsagePercentage}% занято (${formatBytes(metrics.freeRamBytes)} свободно)`, enabled: false },
          { label: `Процессор: ${metrics.cpuUsagePercentage}% загрузка`, enabled: false },
          { type: 'separator' },
          {
            label: 'Открыть главное окно',
            click: () => {
              if (win) {
                win.show()
                win.focus()
              } else {
                createWindow()
              }
            }
          },
          {
            label: 'Быстрая очистка кэшей',
            click: () => {
              if (win) {
                win.show()
                win.webContents.send('navigate-tab', 'smart-clean')
              }
            }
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
    setInterval(updateTrayMenu, 30000)

    tray.on('click', () => {
      if (win) {
        if (win.isVisible()) win.focus()
        else win.show()
      } else {
        createWindow()
      }
    })
  } catch (err) {
    console.error('[Main] Tray creation error:', err)
  }
}

app.whenReady().then(async () => {
  await createWindow()
  setupTray()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  const allWindows = BrowserWindow.getAllWindows()
  if (allWindows.length) {
    allWindows[0].focus()
  } else {
    createWindow()
  }
})
