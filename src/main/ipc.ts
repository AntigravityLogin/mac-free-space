import { ipcMain, app } from 'electron'
import { getCleanupHistory, clearCleanupHistory } from './services/history'
import { getDiskUsage } from './services/disk'
import { scanSmartCleanItems, cleanItems } from './services/cleaner'
import { scanDevCleanItems } from './services/devClean'
import { scanLargeFiles } from './services/largeFiles'
import { findDuplicateFiles } from './services/duplicates'
import { scanInstalledApplications } from './services/applications'
import { scanOrphanedItems } from './services/orphaned'
import { scanMobileSyncBackups } from './services/mobileSync'
import { scanStartupItems, toggleStartupItem, stopStartupItem, startStartupItem } from './services/startup'
import { getWhitelist, addToWhitelist, removeFromWhitelist } from './services/whitelist'
import { scanSimilarPhotos } from './services/similarPhotos'
import { scanDownloadsFolder } from './services/downloads'
import { scanBrowserCaches } from './services/browsers'
import { scanMessengerCaches } from './services/messengers'
import { getSystemMetrics, rebuildSpotlightIndex, purgeMemory } from './services/sysMetrics'
import { getDetailedMemoryInfo, getProcessesMemory, killProcess, killProcessGroup, executeMemoryAction } from './services/memory'
import { calculateStorageBreakdown } from './services/storageBreakdown'
import { getDataVolumeSummary, scanDataFolder } from './services/dataAnalyzer'
import { DNS_PROFILES, AI_DNS_PROFILES, TTL_PROFILES, getCurrentDnsStatus, applyDnsProfile, getCurrentTtl, applyTtlProfile } from './services/dnsManager'
import { listLocalSnapshots, deleteLocalSnapshot, flushDNS, revealInFinder, openDirectoryPicker } from './services/system'
import { checkFullDiskAccess, openFullDiskAccessSettings } from './services/permissions'
import { logger } from './services/logger'
import { scanCache, invalidateScanCaches, invalidateDiskCaches } from './services/cache'
import { cancelRegisteredScan } from './services/scanRegistry'
import { scanInstalledAppsWithDetails, createUninstallPlan, executeUninstall, executeBatchUninstall } from './services/uninstaller'
import { AppInstallInfo, UninstallPlan } from '../types'

let handlersRegistered = false

export function registerIpcHandlers(): void {
  if (handlersRegistered) return
  handlersRegistered = true

  // Logs management
  ipcMain.handle('logs:get', () => {
    return logger.getLogs()
  })

  ipcMain.handle('logs:clear', () => {
    logger.clearLogs()
    return true
  })

  ipcMain.handle('logs:add', (_, level: any, category: any, message: string, details?: any) => {
    return logger.add(level || 'info', category || 'system', message, details)
  })

  // App version (single source of truth: package.json via Electron)
  ipcMain.handle('app:getVersion', () => app.getVersion())

  // Cleanup history (Dashboard widget)
  ipcMain.handle('history:get', async () => getCleanupHistory())
  ipcMain.handle('history:clear', async () => clearCleanupHistory())

  // --- Input validation helpers for destructive handlers ---
  const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
  const isValidPid = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 1
  const isStringArray = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0)

  // Data Volume deep breakdown
  ipcMain.handle('dataAnalyzer:getSummary', async () => {
    try {
      return await getDataVolumeSummary()
    } catch (err) {
      logger.error('system', '[IPC] dataAnalyzer:getSummary error:', err)
      return null
    }
  })

  ipcMain.handle('dataAnalyzer:scanFolder', async (_, targetPath: string) => {
    try {
      return await scanDataFolder(targetPath)
    } catch (err) {
      logger.error('system', '[IPC] dataAnalyzer:scanFolder error:', err)
      return null
    }
  })

  // Storage breakdown ("Where did space go")
  ipcMain.handle('storage:getBreakdown', async () => {
    try {
      return await calculateStorageBreakdown()
    } catch (err) {
      logger.error('system', '[IPC] storage:getBreakdown error:', err)
      return null
    }
  })

  // RAM purge
  ipcMain.handle('system:purgeRAM', async () => {
    try {
      return await purgeMemory()
    } catch (err) {
      logger.error('system', '[IPC] system:purgeRAM error:', err)
      return { freedBytes: 0, beforeUsedBytes: 0, afterUsedBytes: 0, beforePercentage: 0, afterPercentage: 0 }
    }
  })

  // Deep Memory Analytics & Cleanup
  ipcMain.handle('memory:getDetailedInfo', async () => {
    try {
      return await getDetailedMemoryInfo()
    } catch (err) {
      logger.error('system', '[IPC] memory:getDetailedInfo error:', err)
      return null
    }
  })

  ipcMain.handle('memory:getProcesses', async () => {
    try {
      return await getProcessesMemory()
    } catch (err) {
      logger.error('system', '[IPC] memory:getProcesses error:', err)
      return []
    }
  })

  ipcMain.handle('memory:killProcess', async (_, pid: number, force?: boolean) => {
    if (!isValidPid(pid)) return { success: false, message: 'Некорректный PID' }
    try {
      return await killProcess(pid, force === true)
    } catch (err: any) {
      return { success: false, message: err.message || 'Ошибка завершения процесса' }
    }
  })

  ipcMain.handle('memory:killProcessGroup', async (_, pids: number[], force?: boolean) => {
    if (!Array.isArray(pids) || pids.length === 0 || !pids.every(isValidPid)) {
      return { success: false, message: 'Некорректный список PID' }
    }
    try {
      return await killProcessGroup(pids, force === true)
    } catch (err: any) {
      return { success: false, message: err.message || 'Ошибка завершения группы процессов' }
    }
  })

  ipcMain.handle('memory:executeAction', async (_, actionId: string) => {
    if (!isNonEmptyString(actionId)) return { success: false, message: 'Некорректное действие' }
    try {
      return await executeMemoryAction(actionId)
    } catch (err: any) {
      return { success: false, message: err.message || 'Ошибка выполнения действия' }
    }
  })

  // DNS Manager
  ipcMain.handle('dns:getProfiles', () => {
    return DNS_PROFILES
  })

  ipcMain.handle('dns:getStatus', async () => {
    try {
      return await getCurrentDnsStatus()
    } catch (err) {
      logger.warn('dns', 'getCurrentDnsStatus failed, returning defaults', err)
      return { activeInterface: 'Wi-Fi', currentServers: [], isCustom: false }
    }
  })

  ipcMain.handle('dns:apply', async (_, profileId: string | null) => {
    if (profileId !== null && !isNonEmptyString(profileId)) {
      return { success: false, message: 'Некорректный DNS-профиль' }
    }
    try {
      return await applyDnsProfile(profileId)
    } catch (err: any) {
      return { success: false, message: err.message || 'Ошибка применения DNS' }
    }
  })

  // AI-DNS каталог (для стабильной работы Gemini/Antigravity из России)
  ipcMain.handle('dns:getAiProfiles', () => {
    return AI_DNS_PROFILES
  })

  // TTL Manager (обход DPI-блокировок: sysctl net.inet.ip.ttl / net.inet6.ip6.hlim)
  ipcMain.handle('dns:getTtlProfiles', () => {
    return TTL_PROFILES
  })

  ipcMain.handle('dns:getTtlStatus', async () => {
    try {
      return await getCurrentTtl()
    } catch (err) {
      logger.warn('dns', 'getCurrentTtl failed, returning defaults', err)
      return { ttl: 64, hopLimit: 64, isCustom: false }
    }
  })

  ipcMain.handle('dns:applyTtl', async (_, profileId: string) => {
    if (!isNonEmptyString(profileId)) return { success: false, message: 'Некорректный TTL-профиль' }
    try {
      return await applyTtlProfile(profileId)
    } catch (err: any) {
      return { success: false, message: err.message || 'Ошибка изменения TTL' }
    }
  })

  // Disk metrics
  ipcMain.handle('disk:getUsage', async () => {
    try {
      return await getDiskUsage()
    } catch (err) {
      logger.error('system', '[IPC] disk:getUsage error:', err)
      return {
        mount: '/',
        filesystem: 'Macintosh HD',
        totalBytes: 0,
        usedBytes: 0,
        freeBytes: 0,
        usedPercentage: 0
      }
    }
  })

  // System real-time metrics (RAM/CPU)
  ipcMain.handle('metrics:get', () => {
    try {
      return getSystemMetrics()
    } catch (err) {
      logger.error('system', '[IPC] metrics:get error:', err)
      return null
    }
  })

  ipcMain.handle('system:rebuildSpotlight', async () => {
    try {
      return await rebuildSpotlightIndex()
    } catch (err: any) {
      return { success: false, message: err.message }
    }
  })

  // Similar photos (perceptual hash)
  ipcMain.handle('photos:scanSimilar', async (_, searchDir?: string, maxDistance?: number) => {
    try {
      return await scanSimilarPhotos(searchDir, maxDistance)
    } catch (err) {
      logger.error('system', '[IPC] photos:scanSimilar error:', err)
      return []
    }
  })

  // Downloads folder organizer
  ipcMain.handle('downloads:scan', async () => {
    try {
      return await scanDownloadsFolder()
    } catch (err) {
      logger.error('system', '[IPC] downloads:scan error:', err)
      return []
    }
  })

  // Browser caches
  ipcMain.handle('browsers:scan', async () => {
    try {
      return await scanBrowserCaches()
    } catch (err) {
      logger.error('system', '[IPC] browsers:scan error:', err)
      return []
    }
  })

  // Messenger caches (Telegram, WhatsApp, Viber, Discord, Slack, imo)
  ipcMain.handle('messengers:scan', async () => {
    try {
      return await scanMessengerCaches()
    } catch (err) {
      logger.error('system', '[IPC] messengers:scan error:', err)
      return []
    }
  })

  // Installed applications
  ipcMain.handle('apps:scan', async () => {
    try {
      return await scanInstalledApplications()
    } catch (err) {
      logger.error('system', '[IPC] apps:scan error:', err)
      return []
    }
  })

  // Uninstaller Pro - Enhanced app scanning with associated files
  ipcMain.handle('uninstaller:scanApps', async () => {
    try {
      return await scanInstalledAppsWithDetails()
    } catch (err) {
      logger.error('system', '[IPC] uninstaller:scanApps error:', err)
      return []
    }
  })

  ipcMain.handle('uninstaller:createPlan', async (_, appInfo: AppInstallInfo, includeProtected?: boolean) => {
    try {
      return await createUninstallPlan(appInfo, includeProtected)
    } catch (err: any) {
      logger.error('system', '[IPC] uninstaller:createPlan error:', err)
      return { itemsToRemove: [], totalFreedBytes: 0, warnings: [err.message], requiresAdmin: false }
    }
  })

  ipcMain.handle('uninstaller:execute', async (_, plan: UninstallPlan, permanent?: boolean) => {
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.itemsToRemove) || !plan.appInfo || typeof plan.appInfo !== 'object') {
      return { freedBytes: 0, deletedPaths: [], failedPaths: [{ path: '', error: 'Некорректный план удаления' }], appName: '', bundleId: '' }
    }
    try {
      return await executeUninstall(plan, permanent === true)
    } catch (err: any) {
      logger.error('system', '[IPC] uninstaller:execute error:', err)
      return { freedBytes: 0, deletedPaths: [], failedPaths: [{ path: '', error: err.message }], appName: '', bundleId: '' }
    }
  })

  ipcMain.handle('uninstaller:executeBatch', async (_, plans: UninstallPlan[], permanent?: boolean) => {
    if (!Array.isArray(plans) || plans.some((p) => !p || !Array.isArray(p.itemsToRemove) || !p.appInfo)) {
      return []
    }
    try {
      return await executeBatchUninstall(plans, permanent === true)
    } catch (err: any) {
      logger.error('system', '[IPC] uninstaller:executeBatch error:', err)
      return []
    }
  })

  // Orphaned leftovers cleaner
  ipcMain.handle('orphaned:scan', async () => {
    try {
      return await scanOrphanedItems()
    } catch (err) {
      logger.error('system', '[IPC] orphaned:scan error:', err)
      return []
    }
  })

  // iOS MobileSync backups
  ipcMain.handle('mobileSync:scan', async () => {
    try {
      return await scanMobileSyncBackups()
    } catch (err) {
      logger.error('system', '[IPC] mobileSync:scan error:', err)
      return []
    }
  })

  // Startup items manager
  ipcMain.handle('startup:scan', async () => {
    try {
      return await scanStartupItems()
    } catch (err) {
      logger.error('system', '[IPC] startup:scan error:', err)
      return []
    }
  })

  ipcMain.handle('startup:toggle', async (_, itemPath: string) => {
    if (!isNonEmptyString(itemPath)) return { success: false, error: 'Некорректный путь' }
    try {
      return await toggleStartupItem(itemPath)
    } catch (err: any) {
      logger.error('system', '[IPC] startup:toggle error:', err)
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('startup:stop', async (_, itemPath: string, label: string) => {
    if (!isNonEmptyString(itemPath) || !isNonEmptyString(label)) return { success: false, error: 'Некорректные параметры' }
    try {
      return await stopStartupItem(itemPath, label)
    } catch (err: any) {
      logger.error('system', '[IPC] startup:stop error:', err)
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('startup:start', async (_, itemPath: string) => {
    if (!isNonEmptyString(itemPath)) return { success: false, error: 'Некорректный путь' }
    try {
      return await startStartupItem(itemPath)
    } catch (err: any) {
      logger.error('system', '[IPC] startup:start error:', err)
      return { success: false, error: err.message }
    }
  })

  // Whitelist manager
  ipcMain.handle('whitelist:get', async () => {
    try {
      return await getWhitelist()
    } catch (err) {
      logger.warn('whitelist', 'getWhitelist failed', err)
      return []
    }
  })

  ipcMain.handle('whitelist:add', async (_, targetPath: string) => {
    if (!isNonEmptyString(targetPath)) return []
    try {
      return await addToWhitelist(targetPath)
    } catch (err) {
      logger.warn('whitelist', 'addToWhitelist failed', err)
      return []
    }
  })

  ipcMain.handle('whitelist:remove', async (_, targetPath: string) => {
    if (!isNonEmptyString(targetPath)) return []
    try {
      return await removeFromWhitelist(targetPath)
    } catch (err) {
      logger.warn('whitelist', 'removeFromWhitelist failed', err)
      return []
    }
  })

  // Smart clean
  ipcMain.handle('cleaner:scanSmart', async () => {
    try {
      return await scanSmartCleanItems()
    } catch (err) {
      logger.error('system', '[IPC] cleaner:scanSmart error:', err)
      return []
    }
  })

  ipcMain.handle('cleaner:clean', async (_, paths: string[], permanent: boolean) => {
    if (!isStringArray(paths)) {
      return { freedBytes: 0, deletedPaths: [], failedPaths: [{ path: '', error: 'Некорректный список путей' }] }
    }
    try {
      return await cleanItems(paths, permanent === true)
    } catch (err: any) {
      logger.error('system', '[IPC] cleaner:clean error:', err)
      return { freedBytes: 0, deletedPaths: [], failedPaths: [{ path: '', error: err.message }] }
    }
  })

  // Dev clean
  ipcMain.handle('dev:scan', async () => {
    try {
      return await scanDevCleanItems()
    } catch (err) {
      logger.error('system', '[IPC] dev:scan error:', err)
      return []
    }
  })

  // Large files
  ipcMain.handle('largeFiles:scan', async (_, scanDir?: string, minSizeBytes?: number) => {
    try {
      return await scanLargeFiles(scanDir, minSizeBytes)
    } catch (err) {
      logger.error('system', '[IPC] largeFiles:scan error:', err)
      return []
    }
  })

  // Duplicates
  ipcMain.handle('duplicates:scan', async (_, searchDir?: string, minSizeBytes?: number) => {
    try {
      return await findDuplicateFiles(searchDir, minSizeBytes)
    } catch (err) {
      logger.error('system', '[IPC] duplicates:scan error:', err)
      return []
    }
  })

  // System & Time Machine
  ipcMain.handle('system:listSnapshots', async () => {
    try {
      return await listLocalSnapshots()
    } catch (err) {
      logger.error('system', '[IPC] system:listSnapshots error:', err)
      return []
    }
  })

  ipcMain.handle('system:deleteSnapshot', async (_, snapshotDate: string) => {
    if (!isNonEmptyString(snapshotDate) || !/^\d{4}-\d{2}-\d{2}/.test(snapshotDate)) {
      return { success: false, message: 'Некорректная дата снимка' }
    }
    try {
      return await deleteLocalSnapshot(snapshotDate)
    } catch (err: any) {
      return { success: false, message: err.message }
    }
  })

  ipcMain.handle('system:flushDNS', async () => {
    try {
      return await flushDNS()
    } catch (err: any) {
      return { success: false, message: err.message }
    }
  })

  ipcMain.handle('system:revealInFinder', (_, filePath: string) => {
    try {
      revealInFinder(filePath)
    } catch (err) {
      logger.error('system', '[IPC] system:revealInFinder error:', err)
    }
  })

  ipcMain.handle('system:selectDirectory', async () => {
    try {
      return await openDirectoryPicker()
    } catch (err) {
      logger.error('system', '[IPC] system:selectDirectory error:', err)
      return null
    }
  })

  // Full Disk Access (TCC) Permissions
  ipcMain.handle('permissions:check', async () => {
    try {
      return await checkFullDiskAccess()
    } catch (err: any) {
      logger.error('system', '[IPC] permissions:check error:', err)
      return {
        hasFullDiskAccess: false,
        testedPaths: [],
        checkedAt: Date.now()
      }
    }
  })

  ipcMain.handle('permissions:openSettings', async () => {
    try {
      return await openFullDiskAccessSettings()
    } catch (err: any) {
      logger.error('system', '[IPC] permissions:openSettings error:', err)
      return { success: false, message: err.message }
    }
  })

  // Cache management
  ipcMain.handle('cache:getStats', () => {
    return scanCache.getStats()
  })

  ipcMain.handle('cache:invalidateScans', () => {
    invalidateScanCaches()
    return { success: true }
  })

  ipcMain.handle('cache:invalidateAll', () => {
    invalidateDiskCaches()
    return { success: true }
  })

  // Scan progress & cancellation (registry lives in services/scanRegistry.ts;
  // the renderer learns scanId from 'scan:progress' events)
  ipcMain.handle('scan:cancel', (_, scanId: string) => {
    if (!isNonEmptyString(scanId)) {
      return { success: false, message: 'Некорректный scanId' }
    }
    return cancelRegisteredScan(scanId)
      ? { success: true, message: 'Scan cancelled' }
      : { success: false, message: 'Scan not found' }
  })
}

