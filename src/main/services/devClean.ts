import * as path from 'path'
import * as os from 'os'
import * as fs from 'fs/promises'
import { CleanableItem } from '../../types'
import { directoryScanner } from './scanner'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

interface DevCacheTarget {
  id: string
  name: string
  relativePaths: string[]
  description: string
  isDev: boolean
}

const DEV_TARGETS: DevCacheTarget[] = [
  {
    id: 'xcode-derived-data',
    name: 'Xcode DerivedData',
    relativePaths: ['Library/Developer/Xcode/DerivedData'],
    description: 'Индексы и промежуточные сборки проектов Xcode.',
    isDev: true
  },
  {
    id: 'xcode-archives',
    name: 'Xcode Archives & Caches',
    relativePaths: [
      'Library/Developer/Xcode/Archives',
      'Library/Caches/com.apple.dt.Xcode'
    ],
    description: 'Архивы сборок и кэши Xcode.',
    isDev: true
  },
  {
    id: 'xcode-simulators',
    name: 'iOS Simulators Caches',
    relativePaths: ['Library/Developer/CoreSimulator/Caches'],
    description: 'Временные кэши симуляторов iOS/watchOS/tvOS.',
    isDev: true
  },
  {
    id: 'cocoapods-cache',
    name: 'CocoaPods Cache',
    relativePaths: ['Library/Caches/CocoaPods'],
    description: 'Загруженные поды и спецификации CocoaPods.',
    isDev: true
  },
  {
    id: 'android-caches',
    name: 'Android Studio / AVD',
    relativePaths: ['.android/build-cache', '.android/avd', 'Library/Android/sdk/system-images'],
    description: 'Кэш сборок Android, образы эмуляторов AVD.',
    isDev: true
  },
  {
    id: 'docker-cache',
    name: 'Docker Desktop Caches',
    relativePaths: ['Library/Containers/com.docker.docker/Data/vms', '.docker/buildx/refs'],
    description: 'Локальные образы, контейнеры и build cache Docker.',
    isDev: true
  },
  {
    id: 'npm-cache',
    name: 'Node.js (NPM Cache)',
    relativePaths: ['.npm/_cacache', '.npm'],
    description: 'Кэш загруженных пакетов NPM (~/.npm).',
    isDev: true
  },
  {
    id: 'yarn-cache',
    name: 'Yarn Cache',
    relativePaths: ['Library/Caches/Yarn', '.yarn/cache'],
    description: 'Кэш загруженных пакетов Yarn.',
    isDev: true
  },
  {
    id: 'pnpm-cache',
    name: 'PNPM Store & Cache',
    relativePaths: ['Library/pnpm/store', 'Library/Caches/pnpm', '.pnpm-store'],
    description: 'Глобальное хранилище и кэш пакетов PNPM.',
    isDev: true
  },
  {
    id: 'bun-cache',
    name: 'Bun Cache',
    relativePaths: ['.bun/install/cache'],
    description: 'Кэш пакетов рантайма Bun.',
    isDev: true
  },
  {
    id: 'pip-cache',
    name: 'Python (Pip Cache)',
    relativePaths: ['Library/Caches/pip', '.cache/pip'],
    description: 'Кэш пакетов Python pip.',
    isDev: true
  },
  {
    id: 'homebrew-cache',
    name: 'Homebrew Cache',
    relativePaths: ['Library/Caches/Homebrew'],
    description: 'Загруженные тарболы и исходники формул Homebrew.',
    isDev: true
  },
  {
    id: 'gradle-cache',
    name: 'Gradle Cache',
    relativePaths: ['.gradle/caches'],
    description: 'Кэш сборщика Gradle и зависимостей JVM/Android.',
    isDev: true
  },
  {
    id: 'cargo-cache',
    name: 'Rust (Cargo Cache)',
    relativePaths: ['.cargo/registry/cache'],
    description: 'Кэш исходников крэйтов Cargo (Rust).',
    isDev: true
  },
  {
    id: 'go-cache',
    name: 'Go (Build & Module Cache)',
    relativePaths: ['Library/Caches/go-build', 'go/pkg'],
    description: 'Кэш компилятора Go (~/Library/Caches/go-build) и кэш загруженных модулей (~/go/pkg).',
    isDev: true
  },
  {
    id: 'unity-unreal-cache',
    name: 'Unity & Unreal Caches',
    relativePaths: [
      'Library/Caches/com.unity3d.UnityEditor',
      'Library/Application Support/Epic/UnrealEngine/Common/DerivedDataCache'
    ],
    description: 'Кэши шейдеров и ассетов игровых движков Unity и Unreal Engine.',
    isDev: true
  }
]

async function scanDevCleanItemsInternal(): Promise<CleanableItem[]> {
  logger.info('dev', 'Запущено сканирование кэшей разработки (Xcode, NPM, Yarn, Pip, Docker, Rust, Android, Brew, Go)...')
  const home = os.homedir()
  const items: CleanableItem[] = []

  for (const target of DEV_TARGETS) {
    let totalSize = 0
    let validPath: string | null = null
    const subItems: Array<{ name: string; path: string; sizeBytes: number }> = []

    for (const relPath of target.relativePaths) {
      const fullPath = path.join(home, relPath)
      try {
        const stats = await fs.stat(fullPath)
        if (stats.isDirectory()) {
          const result = await directoryScanner.getDirectorySize(fullPath, { maxDepth: 15 })
          const sz = result.sizeBytes
          if (sz > 0) {
            totalSize += sz
            validPath = validPath || fullPath
            subItems.push({
              name: path.basename(fullPath),
              path: fullPath,
              sizeBytes: sz
            })
          }
        }
      } catch {
        // Path doesn't exist
      }
    }

    if (totalSize > 0 && validPath) {
      items.push({
        id: target.id,
        name: target.name,
        path: validPath,
        category: 'dev',
        sizeBytes: totalSize,
        description: target.description,
        removable: true,
        isDev: true,
        subItems
      })
    }
  }

  const totalDevSize = items.reduce((acc, i) => acc + i.sizeBytes, 0)
  logger.success('dev', `Сканирование кэшей разработки завершено: найдено категорий: ${items.length}, объем: ${(totalDevSize / (1024 * 1024)).toFixed(1)} МБ`)

  return items
}

// Exported function with caching (60s TTL - heavy operation)
export async function scanDevCleanItems(): Promise<CleanableItem[]> {
  return withCache(CACHE_KEYS.DEV_CLEAN, scanDevCleanItemsInternal, CACHE_TTL.LONG)
}

