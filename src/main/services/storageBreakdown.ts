import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { StorageBreakdown, StorageCategoryItem } from '../../types'
import { getDiskUsage } from './disk'
import { getDirectorySize } from './cleaner'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

const execFileAsync = promisify(execFile)

async function safeDirSize(dirPath: string, maxDepth = 2): Promise<number> {
  try {
    const stats = await fs.stat(dirPath)
    if (stats.isDirectory()) {
      return await getDirectorySize(dirPath, maxDepth)
    } else if (stats.isFile()) {
      return stats.size
    }
    return 0
  } catch {
    return 0
  }
}

async function calculateStorageBreakdownInternal(): Promise<StorageBreakdown> {
  logger.info('disk', 'Запущен детальный анализ распределения хранилища ("Куда делось место?")...')
  const home = os.homedir()
  const disk = await getDiskUsage()
  const totalUsed = disk.usedBytes


  // 1. Calculate visible user folders
  const userFolderTargets = [
    { name: 'Программы (/Applications)', path: '/Applications' },
    { name: 'Документы (~/Documents)', path: path.join(home, 'Documents') },
    { name: 'Загрузки (~/Downloads)', path: path.join(home, 'Downloads') },
    { name: 'Изображения (~/Pictures)', path: path.join(home, 'Pictures') },
    { name: 'Фильмы (~/Movies)', path: path.join(home, 'Movies') },
    { name: 'Музыка (~/Music)', path: path.join(home, 'Music') },
    { name: 'Рабочий стол (~/Desktop)', path: path.join(home, 'Desktop') }
  ]

  const userCategorySizes = await Promise.all(
    userFolderTargets.map(async (f) => ({
      name: f.name,
      path: f.path,
      sizeBytes: await safeDirSize(f.path, 3)
    }))
  )

  const totalUserFiles = userCategorySizes.reduce((acc, curr) => acc + curr.sizeBytes, 0)

  // 2. Measure System Data categories in parallel within Data volume
  const [
    cachesSize,
    logsSize,
    xcodeSize,
    dockerSize,
    devPackagesSize,
    mobileSyncSize,
    mailSize,
    swapSize,
    snapshotsCount
  ] = await Promise.all([
    // User caches
    safeDirSize(path.join(home, 'Library', 'Caches'), 2),

    // User & System logs
    (async () => {
      const uLogs = await safeDirSize(path.join(home, 'Library', 'Logs'), 2)
      const sLogs = await safeDirSize('/private/var/log', 1)
      return uLogs + sLogs
    })(),

    // Xcode
    (async () => {
      const dd = await safeDirSize(path.join(home, 'Library/Developer/Xcode/DerivedData'), 2)
      const arch = await safeDirSize(path.join(home, 'Library/Developer/Xcode/Archives'), 2)
      return dd + arch
    })(),

    // Docker VM
    (async () => {
      const vms = await safeDirSize(path.join(home, 'Library/Containers/com.docker.docker/Data/vms'), 2)
      const root = await safeDirSize(path.join(home, '.docker'), 2)
      return vms + root
    })(),

    // Dev package caches (npm, cargo, pip, go, gradle)
    (async () => {
      const npm = await safeDirSize(path.join(home, '.npm'), 5)
      const cargo = await safeDirSize(path.join(home, '.cargo/registry/cache'), 5)
      const pip = await safeDirSize(path.join(home, 'Library/Caches/pip'), 5)
      const goBuild = await safeDirSize(path.join(home, 'Library/Caches/go-build'), 5)
      const goPkg = await safeDirSize(path.join(home, 'go/pkg'), 8)
      const gradle = await safeDirSize(path.join(home, '.gradle/caches'), 5)
      return npm + cargo + pip + goBuild + goPkg + gradle
    })(),

    // iOS Backups
    safeDirSize(path.join(home, 'Library/Application Support/MobileSync/Backup'), 2),

    // Mail attachments
    (async () => {
      const m1 = await safeDirSize(path.join(home, 'Library/Mail'), 2)
      const m2 = await safeDirSize(path.join(home, 'Library/Containers/com.apple.mail/Data/Library/Caches'), 2)
      return m1 + m2
    })(),

    // Swap and sleepimage fallback
    (async () => {
      let sz = 0
      try {
        const vmEntries = await fs.readdir('/private/var/vm', { withFileTypes: true })
        for (const e of vmEntries) {
          const p = path.join('/private/var/vm', e.name)
          const st = await fs.stat(p)
          sz += st.size
        }
      } catch {
        // May require root
      }
      return sz
    })(),

    // Local APFS snapshots
    (async () => {
      try {
        const { stdout } = await execFileAsync('tmutil', ['listlocalsnapshots', '/'])
        const lines = stdout.split('\n').filter(l => l.includes('com.apple.TimeMachine'))
        return lines.length
      } catch {
        return 0
      }
    })()
  ])

  // APFS metadata values
  const isAPFS = Boolean(disk.isAPFS)
  const systemVolumeBytes = disk.systemBytes || 0
  const dataVolumeBytes = disk.dataBytes || 0
  const vmVolumeBytes = disk.vmBytes || swapSize
  const prebootBytes = disk.prebootBytes || 0
  const recoveryBytes = disk.recoveryBytes || 0
  const updateBytes = disk.updateBytes || 0
  const otherVolumesBytes = prebootBytes + recoveryBytes + updateBytes

  // APFS snapshot sizes are not exposed by tmutil; this is a rough estimate
  // (~2.5 GB/snapshot) and is labelled as an estimate in the UI category below.
  const snapshotsEstimatedBytes = snapshotsCount * 2.5 * 1024 * 1024 * 1024

  const categories: StorageCategoryItem[] = []

  // 1. Core macOS (Signed System Volume) - exact APFS size
  if (systemVolumeBytes > 0) {
    categories.push({
      id: 'macos-core',
      name: 'Защищённая система macOS (Signed System Volume)',
      description: 'Криптографически подписанный системный том (SSV), системные фреймворки и ядро Darwin.',
      sizeBytes: systemVolumeBytes,
      percentageOfUsed: Math.min(100, Math.round((systemVolumeBytes / totalUsed) * 100)),
      riskLevel: 'protected',
      canClean: false,
      paths: ['/System', '/usr'],
      iconName: 'ShieldAlert'
    })
  }

  // 2. APFS VM / Swap volume
  if (vmVolumeBytes > 0) {
    categories.push({
      id: 'swap',
      name: 'Виртуальная память и образ сна (APFS VM / Swap)',
      description: 'Том виртуальной памяти macOS, файлы свопа и образ оперативной памяти гибернации.',
      sizeBytes: vmVolumeBytes,
      percentageOfUsed: Math.min(100, Math.round((vmVolumeBytes / totalUsed) * 100)),
      riskLevel: 'protected',
      canClean: false,
      paths: ['/private/var/vm'],
      iconName: 'Zap'
    })
  }

  // 3. Preboot & Recovery service volumes
  if (otherVolumesBytes > 0) {
    categories.push({
      id: 'apfs-services',
      name: 'Служебные тома APFS (Preboot / Recovery)',
      description: 'Разделы начальной загрузки iBoot, предзагрузчики и среда восстановления macOS Recovery.',
      sizeBytes: otherVolumesBytes,
      percentageOfUsed: Math.min(100, Math.round((otherVolumesBytes / totalUsed) * 100)),
      riskLevel: 'protected',
      canClean: false,
      paths: ['Preboot', 'Recovery'],
      iconName: 'HardDrive'
    })
  }

  // 4. Snapshots
  if (snapshotsCount > 0) {
    categories.push({
      id: 'snapshots',
      name: `Локальные APFS снимки (${snapshotsCount} шт., размер — оценка)`,
      description: 'Скрытые локальные резервные копии Time Machine. macOS не отдаёт их размер; показана оценка ~2,5 ГБ на снимок.',
      sizeBytes: snapshotsEstimatedBytes,
      percentageOfUsed: Math.min(100, Math.round((snapshotsEstimatedBytes / totalUsed) * 100)),
      riskLevel: 'safe',
      canClean: true,
      paths: [],
      tabTarget: 'system',
      iconName: 'Clock'
    })
  }

  // 5. User Caches
  if (cachesSize > 0) {
    categories.push({
      id: 'caches',
      name: 'Кэши приложений пользователя',
      description: 'Временные файлы, web-кэши и промежуточные данные прикладных программ.',
      sizeBytes: cachesSize,
      percentageOfUsed: Math.min(100, Math.round((cachesSize / totalUsed) * 100)),
      riskLevel: 'safe',
      canClean: true,
      paths: [path.join(home, 'Library/Caches')],
      tabTarget: 'smart-clean',
      iconName: 'Sparkles'
    })
  }

  // 6. Xcode
  if (xcodeSize > 0) {
    categories.push({
      id: 'xcode',
      name: 'Xcode DerivedData и архивы',
      description: 'Индексы проектов, артефакты промежуточных сборок и архивы релизов Xcode.',
      sizeBytes: xcodeSize,
      percentageOfUsed: Math.min(100, Math.round((xcodeSize / totalUsed) * 100)),
      riskLevel: 'safe',
      canClean: true,
      paths: [path.join(home, 'Library/Developer/Xcode/DerivedData')],
      tabTarget: 'dev-clean',
      iconName: 'Code2'
    })
  }

  // 7. Docker
  if (dockerSize > 0) {
    categories.push({
      id: 'docker',
      name: 'Docker Desktop VM и контейнеры',
      description: 'Виртуальный диск Docker.raw, кэши слоев и остановленные контейнеры.',
      sizeBytes: dockerSize,
      percentageOfUsed: Math.min(100, Math.round((dockerSize / totalUsed) * 100)),
      riskLevel: 'review',
      canClean: true,
      paths: [path.join(home, 'Library/Containers/com.docker.docker/Data/vms')],
      tabTarget: 'dev-clean',
      iconName: 'Container'
    })
  }

  // 8. Dev package caches
  if (devPackagesSize > 0) {
    categories.push({
      id: 'dev-packages',
      name: 'Пакетные кэши разработчиков',
      description: 'Кэши загруженных модулей NPM, Rust Cargo, Python Pip, Golang и Gradle.',
      sizeBytes: devPackagesSize,
      percentageOfUsed: Math.min(100, Math.round((devPackagesSize / totalUsed) * 100)),
      riskLevel: 'safe',
      canClean: true,
      paths: [path.join(home, '.npm'), path.join(home, '.cargo')],
      tabTarget: 'dev-clean',
      iconName: 'PackageCheck'
    })
  }

  // 9. MobileSync
  if (mobileSyncSize > 0) {
    categories.push({
      id: 'mobilesync',
      name: 'Резервные копии iPhone / iPad',
      description: 'Локальные полные бэкапы мобильных устройств Apple из Finder / iTunes.',
      sizeBytes: mobileSyncSize,
      percentageOfUsed: Math.min(100, Math.round((mobileSyncSize / totalUsed) * 100)),
      riskLevel: 'review',
      canClean: true,
      paths: [path.join(home, 'Library/Application Support/MobileSync/Backup')],
      tabTarget: 'mobilesync',
      iconName: 'Smartphone'
    })
  }

  // 10. Mail
  if (mailSize > 0) {
    categories.push({
      id: 'mail',
      name: 'Почтовые вложения и кэши Mail.app',
      description: 'Сохраненные локально вложения писем, превью и базы данных почты.',
      sizeBytes: mailSize,
      percentageOfUsed: Math.min(100, Math.round((mailSize / totalUsed) * 100)),
      riskLevel: 'review',
      canClean: false,
      paths: [path.join(home, 'Library/Mail')],
      iconName: 'Mail'
    })
  }

  // 11. Logs
  if (logsSize > 0) {
    categories.push({
      id: 'logs',
      name: 'Системные и пользовательские логи',
      description: 'Журналы событий macOS, отчеты о сбоях программ и дампы.',
      sizeBytes: logsSize,
      percentageOfUsed: Math.min(100, Math.round((logsSize / totalUsed) * 100)),
      riskLevel: 'safe',
      canClean: true,
      paths: [path.join(home, 'Library/Logs')],
      tabTarget: 'smart-clean',
      iconName: 'FileText'
    })
  }

  // 12. Calculate unaccounted / CoW data within Data volume
  const scannedDataVolumeCategories = totalUserFiles + cachesSize + logsSize + xcodeSize + dockerSize + devPackagesSize + mobileSyncSize + mailSize + snapshotsEstimatedBytes
  const targetDataVolumeBytes = dataVolumeBytes > 0 ? dataVolumeBytes : Math.max(0, totalUsed - systemVolumeBytes - vmVolumeBytes - otherVolumesBytes)
  const unaccountedDataBytes = Math.max(0, targetDataVolumeBytes - scannedDataVolumeCategories)

  if (unaccountedDataBytes > 100 * 1024 * 1024) { // Show if > 100MB
    categories.push({
      id: 'data-other',
      name: 'Прочие данные и CoW-клоны (Data Volume)',
      description: 'Пользовательские файлы вне стандартных папок, метаданные баз данных и Copy-on-Write клоны APFS.',
      sizeBytes: unaccountedDataBytes,
      percentageOfUsed: Math.min(100, Math.round((unaccountedDataBytes / totalUsed) * 100)),
      riskLevel: 'review',
      canClean: false,
      paths: ['/System/Volumes/Data'],
      tabTarget: 'data-analyzer',
      iconName: 'FolderOpen'
    })
  }

  // Sort categories descending by size
  categories.sort((a, b) => b.sizeBytes - a.sizeBytes)

  const systemDataTotal = Math.max(0, totalUsed - totalUserFiles)

  logger.success('disk', `Анализ хранилища завершен: категорий данных: ${categories.length}, пользовательских файлов: ${(totalUserFiles / (1024 * 1024 * 1024)).toFixed(1)} GB, системных данных: ${(systemDataTotal / (1024 * 1024 * 1024)).toFixed(1)} GB`)

  return {
    totalDiskBytes: disk.totalBytes,
    usedDiskBytes: disk.usedBytes,
    freeDiskBytes: disk.freeBytes,
    userFilesBytes: totalUserFiles,
    systemDataBytes: systemDataTotal,
    unaccountedSystemBytes: 0,
    systemVolumeBytes,
    dataVolumeBytes: targetDataVolumeBytes,
    vmVolumeBytes,
    otherVolumesBytes,
    unaccountedDataBytes,
    isAPFS,
    apfsVolumes: disk.apfsVolumes,
    checksumTotalUsed: disk.checksumTotalUsed,
    categories,
    userCategories: userCategorySizes
  }
}

// Exported function with caching (60s TTL - heavy operation)
export async function calculateStorageBreakdown(): Promise<StorageBreakdown> {
  return withCache(CACHE_KEYS.STORAGE_BREAKDOWN, calculateStorageBreakdownInternal, CACHE_TTL.LONG)
}

