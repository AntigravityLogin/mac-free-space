import * as path from 'path'
import * as os from 'os'
import * as fs from 'fs/promises'
import { BrowserCacheItem } from '../../types'
import { directoryScanner } from './scanner'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

interface BrowserDefinition {
  id: string
  name: string
  iconName: string
  paths: Array<{ type: string; relPath: string }>
}

const BROWSER_DEFS: BrowserDefinition[] = [
  {
    id: 'safari',
    name: 'Apple Safari',
    iconName: 'Compass',
    paths: [
      { type: 'Кэш веб-страниц и графики (Safari & WebKit Cache)', relPath: 'Library/Caches/com.apple.Safari' },
      { type: 'Песочный кэш браузера (Sandboxed Cache)', relPath: 'Library/Containers/com.apple.Safari/Data/Library/Caches/com.apple.Safari' },
      { type: 'Кэш иконок сайтов (Favicons)', relPath: 'Library/Safari/Favicon Cache' },
      { type: 'Кэш иконок для стартовой страницы (Touch Icons)', relPath: 'Library/Safari/Touch Icons Cache' },
      { type: 'Временный кэш движка WebKit', relPath: 'Library/Containers/com.apple.Safari/Data/Library/Caches/com.apple.Safari/WebKitCache' },
      { type: 'Состояние зависших сессий и крашей (Saved State)', relPath: 'Library/Saved Application State/com.apple.Safari.savedState' },
      { type: 'Логи и данные сбоев (Diagnostic Reports)', relPath: 'Library/Logs/DiagnosticReports' }
    ]
  },
  {
    id: 'chrome-debug',
    name: 'Google Chrome (Debug Profile)',
    iconName: 'Chrome',
    paths: [
      { type: 'Основной кэш и данные отладки', relPath: '.config/chrome-debug' }
    ]
  },
  {
    id: 'chrome',
    name: 'Google Chrome',
    iconName: 'Chrome',
    paths: [
      { type: 'Основной кэш HTTP', relPath: 'Library/Caches/Google/Chrome' },
      { type: 'Графический кэш (GrShader / Dawn)', relPath: 'Library/Application Support/Google/Chrome/GrShaderCache' },
      { type: 'Шейдерный кэш', relPath: 'Library/Application Support/Google/Chrome/ShaderCache' },
      { type: 'Graphite Dawn Cache', relPath: 'Library/Application Support/Google/Chrome/GraphiteDawnCache' },
      { type: 'Кэш CRX компонентов', relPath: 'Library/Application Support/Google/Chrome/component_crx_cache' }
    ]
  },
  {
    id: 'chrome-beta',
    name: 'Google Chrome Beta',
    iconName: 'Chrome',
    paths: [
      { type: 'Основной кэш HTTP', relPath: 'Library/Caches/Google/Chrome Beta' },
      { type: 'Графический кэш (GrShader / Dawn)', relPath: 'Library/Application Support/Google/Chrome Beta/GrShaderCache' },
      { type: 'Шейдерный кэш', relPath: 'Library/Application Support/Google/Chrome Beta/ShaderCache' },
      { type: 'Graphite Dawn Cache', relPath: 'Library/Application Support/Google/Chrome Beta/GraphiteDawnCache' },
      { type: 'Кэш CRX компонентов', relPath: 'Library/Application Support/Google/Chrome Beta/component_crx_cache' }
    ]
  },
  {
    id: 'chrome-canary',
    name: 'Google Chrome Canary',
    iconName: 'Chrome',
    paths: [
      { type: 'Основной кэш HTTP', relPath: 'Library/Caches/Google/Chrome Canary' }
    ]
  },
  {
    id: 'chrome-dev',
    name: 'Google Chrome Dev',
    iconName: 'Chrome',
    paths: [
      { type: 'Основной кэш HTTP', relPath: 'Library/Caches/Google/Chrome Dev' }
    ]
  },
  {
    id: 'arc',
    name: 'Arc Browser',
    iconName: 'Globe',
    paths: [
      { type: 'Основной кэш Arc', relPath: 'Library/Caches/company.thebrowser.Browser' },
      { type: 'Графический кэш (GrShader)', relPath: 'Library/Application Support/Arc/User Data/GrShaderCache' }
    ]
  },
  {
    id: 'brave',
    name: 'Brave Browser',
    iconName: 'Shield',
    paths: [
      { type: 'Основной кэш Brave', relPath: 'Library/Caches/BraveSoftware/Brave-Browser' },
      { type: 'Графический кэш (GrShader)', relPath: 'Library/Application Support/BraveSoftware/Brave-Browser/GrShaderCache' }
    ]
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    iconName: 'Globe2',
    paths: [
      { type: 'Основной кэш Edge', relPath: 'Library/Caches/Microsoft Edge' },
      { type: 'Графический кэш (GrShader)', relPath: 'Library/Application Support/Microsoft Edge/GrShaderCache' }
    ]
  },
  {
    id: 'yandex',
    name: 'Yandex Browser',
    iconName: 'Yandex',
    paths: [
      { type: 'Основной кэш HTTP', relPath: 'Library/Caches/Yandex/YandexBrowser' },
      { type: 'Графический кэш (GrShader / Dawn)', relPath: 'Library/Application Support/Yandex/YandexBrowser/GrShaderCache' },
      { type: 'Шейдерный кэш', relPath: 'Library/Application Support/Yandex/YandexBrowser/ShaderCache' },
      { type: 'Graphite Dawn Cache', relPath: 'Library/Application Support/Yandex/YandexBrowser/GraphiteDawnCache' },
      { type: 'Кэш CRX компонентов', relPath: 'Library/Application Support/Yandex/YandexBrowser/component_crx_cache' },
      { type: 'GPU Persistent Cache', relPath: 'Library/Application Support/Yandex/YandexBrowser/GPUPersistentCache' },
      { type: 'Кэш профиля (GPU Cache)', relPath: 'Library/Application Support/Yandex/YandexBrowser/Default/GPUCache' },
      { type: 'Кэш отчетов о сбоях (Crashpad)', relPath: 'Library/Application Support/Yandex/YandexBrowser/Crashpad' }
    ]
  },
  {
    id: 'firefox',
    name: 'Mozilla Firefox',
    iconName: 'Flame',
    paths: [
      { type: 'Кэш страниц и медиа', relPath: 'Library/Caches/Firefox' }
    ]
  }
]

async function scanBrowserCachesInternal(): Promise<BrowserCacheItem[]> {
  logger.info('browsers', 'Запущено сканирование кэшей браузеров (Safari, Chrome, Chrome Beta, Yandex, Arc, Brave, Edge, Firefox)...')
  const home = os.homedir()
  const results: BrowserCacheItem[] = []

  for (const b of BROWSER_DEFS) {
    let totalSize = 0
    let detected = false
    const existingPaths: Array<{ type: string; path: string; sizeBytes: number }> = []
    const seenPaths = new Set<string>()

    for (const p of b.paths) {
      const fullPath = path.join(home, p.relPath)
      if (seenPaths.has(fullPath)) continue

      try {
        const stats = await fs.stat(fullPath)
        detected = true
        const size = stats.isDirectory()
          ? (await directoryScanner.getDirectorySize(fullPath, { maxDepth: 5 })).sizeBytes
          : stats.size
        if (size > 0) {
          seenPaths.add(fullPath)
          totalSize += size
          existingPaths.push({
            type: p.type,
            path: fullPath,
            sizeBytes: size
          })
        }
      } catch {
        // Path does not exist
      }
    }

    if (detected && totalSize > 0) {
      existingPaths.sort((a, b) => b.sizeBytes - a.sizeBytes)
      results.push({
        id: b.id,
        browserName: b.name,
        iconName: b.iconName,
        paths: existingPaths,
        totalSizeBytes: totalSize,
        detected: true
      })
    }
  }

  results.sort((a, b) => b.totalSizeBytes - a.totalSizeBytes)
  const totalBrowsersSize = results.reduce((acc, i) => acc + i.totalSizeBytes, 0)
  logger.success('browsers', `Сканирование кэшей браузеров завершено: обнаружено браузеров: ${results.length}, общий объем: ${(totalBrowsersSize / (1024 * 1024)).toFixed(1)} МБ`)

  return results
}

// Exported function with caching (60s TTL)
export async function scanBrowserCaches(): Promise<BrowserCacheItem[]> {
  return withCache(CACHE_KEYS.BROWSER_CACHES, scanBrowserCachesInternal, CACHE_TTL.LONG)
}

