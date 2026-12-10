import { contextBridge, ipcRenderer } from 'electron'
import type { AppInstallInfo, UninstallPlan, UninstallResult, LogEntry } from '../types'

const api = {
  // Storage breakdown ("Where did space go")
  getStorageBreakdown: () => ipcRenderer.invoke('storage:getBreakdown'),

  // Data Volume deep analyzer
  getDataVolumeSummary: () => ipcRenderer.invoke('dataAnalyzer:getSummary'),
  scanDataFolder: (targetPath?: string) => ipcRenderer.invoke('dataAnalyzer:scanFolder', targetPath || '/System/Volumes/Data'),

  // RAM purge & metrics
  purgeRAM: () => ipcRenderer.invoke('system:purgeRAM'),
  getSystemMetrics: () => ipcRenderer.invoke('metrics:get'),
  rebuildSpotlight: () => ipcRenderer.invoke('system:rebuildSpotlight'),

  // Deep Memory Analytics & Cleanup
  getDetailedMemoryInfo: () => ipcRenderer.invoke('memory:getDetailedInfo'),
  getProcessesMemory: () => ipcRenderer.invoke('memory:getProcesses'),
  killProcess: (pid: number, force = false) => ipcRenderer.invoke('memory:killProcess', pid, force),
  killProcessGroup: (pids: number[], force = false) => ipcRenderer.invoke('memory:killProcessGroup', pids, force),
  executeMemoryAction: (actionId: string) => ipcRenderer.invoke('memory:executeAction', actionId),

  // DNS Manager
  getDnsProfiles: () => ipcRenderer.invoke('dns:getProfiles'),
  getDnsStatus: () => ipcRenderer.invoke('dns:getStatus'),
  applyDns: (profileId: string | null) => ipcRenderer.invoke('dns:apply', profileId),

  // AI-DNS (стабильный доступ к Gemini / Antigravity из России)
  getAiDnsProfiles: () => ipcRenderer.invoke('dns:getAiProfiles'),

  // TTL Manager (обход DPI-блокировок: sysctl net.inet.ip.ttl / net.inet6.ip6.hlim)
  getTtlProfiles: () => ipcRenderer.invoke('dns:getTtlProfiles'),
  getTtlStatus: () => ipcRenderer.invoke('dns:getTtlStatus'),
  applyTtl: (profileId: string) => ipcRenderer.invoke('dns:applyTtl', profileId),

  // Disk metrics
  getDiskUsage: () => ipcRenderer.invoke('disk:getUsage'),

  // Similar photos (perceptual hash)
  scanSimilarPhotos: (searchDir?: string, maxDistance?: number) =>
    ipcRenderer.invoke('photos:scanSimilar', searchDir, maxDistance),

  // Downloads organizer
  scanDownloads: () => ipcRenderer.invoke('downloads:scan'),

  // Browser caches
  scanBrowserCaches: () => ipcRenderer.invoke('browsers:scan'),

  // Messenger caches
  scanMessengerCaches: () => ipcRenderer.invoke('messengers:scan'),

  // Applications
  scanApplications: () => ipcRenderer.invoke('apps:scan'),

  // Uninstaller Pro
  scanInstalledAppsWithDetails: (): Promise<AppInstallInfo[]> => ipcRenderer.invoke('uninstaller:scanApps'),
  createUninstallPlan: (appInfo: AppInstallInfo, includeProtected?: boolean): Promise<UninstallPlan> =>
    ipcRenderer.invoke('uninstaller:createPlan', appInfo, includeProtected),
  executeUninstall: (plan: UninstallPlan, permanent?: boolean): Promise<UninstallResult> =>
    ipcRenderer.invoke('uninstaller:execute', plan, permanent),
  executeBatchUninstall: (plans: UninstallPlan[], permanent?: boolean): Promise<UninstallResult[]> =>
    ipcRenderer.invoke('uninstaller:executeBatch', plans, permanent),

  // Orphaned leftovers
  scanOrphanedItems: () => ipcRenderer.invoke('orphaned:scan'),

  // MobileSync iOS Backups
  scanMobileSyncBackups: () => ipcRenderer.invoke('mobileSync:scan'),

  // Startup Items
  scanStartupItems: () => ipcRenderer.invoke('startup:scan'),
  toggleStartupItem: (path: string) => ipcRenderer.invoke('startup:toggle', path),
  stopStartupItem: (path: string, label: string) => ipcRenderer.invoke('startup:stop', path, label),
  startStartupItem: (path: string) => ipcRenderer.invoke('startup:start', path),

  // Whitelist
  getWhitelist: () => ipcRenderer.invoke('whitelist:get'),
  addToWhitelist: (path: string) => ipcRenderer.invoke('whitelist:add', path),
  removeFromWhitelist: (path: string) => ipcRenderer.invoke('whitelist:remove', path),

  // Smart Clean
  scanSmartClean: () => ipcRenderer.invoke('cleaner:scanSmart'),
  cleanItems: (paths: string[], permanent = false) =>
    ipcRenderer.invoke('cleaner:clean', paths, permanent),

  // Dev Clean
  scanDevClean: () => ipcRenderer.invoke('dev:scan'),

  // Large Files
  scanLargeFiles: (scanDir?: string, minSizeBytes?: number) =>
    ipcRenderer.invoke('largeFiles:scan', scanDir, minSizeBytes),

  // Duplicates
  scanDuplicates: (searchDir?: string, minSizeBytes?: number) =>
    ipcRenderer.invoke('duplicates:scan', searchDir, minSizeBytes),

  // System & Time Machine
  listSnapshots: () => ipcRenderer.invoke('system:listSnapshots'),
  deleteSnapshot: (snapshotDate: string) =>
    ipcRenderer.invoke('system:deleteSnapshot', snapshotDate),
  flushDNS: () => ipcRenderer.invoke('system:flushDNS'),
  revealInFinder: (filePath: string) => ipcRenderer.invoke('system:revealInFinder', filePath),
  selectDirectory: () => ipcRenderer.invoke('system:selectDirectory'),

  // Permissions & Full Disk Access (TCC)
  checkPermissions: () => ipcRenderer.invoke('permissions:check'),
  openPrivacySettings: () => ipcRenderer.invoke('permissions:openSettings'),

  // Logging
  getLogs: () => ipcRenderer.invoke('logs:get'),
  clearLogs: () => ipcRenderer.invoke('logs:clear'),
  log: (level: string, category: string, message: string, details?: any) =>
    ipcRenderer.invoke('logs:add', level, category, message, details),
  onLogEntry: (callback: (entry: LogEntry) => void) => {
    const handler = (_: unknown, entry: LogEntry) => callback(entry)
    ipcRenderer.on('log:entry', handler)
    return () => {
      ipcRenderer.removeListener('log:entry', handler)
    }
  },

  // Scan cache management (handlers registered in main ipc.ts)
  getScanCacheStats: () => ipcRenderer.invoke('cache:getStats'),
  invalidateScanCaches: () => ipcRenderer.invoke('cache:invalidateScans'),
  invalidateAllCaches: () => ipcRenderer.invoke('cache:invalidateAll'),

  // Scan progress & cancellation. scanId arrives with every 'scan:progress'
  // event via onScanProgress below; pass it back to cancel that scan.
  onScanProgress: (callback: (progress: { scanId: string; currentPath: string; bytesScanned: number; itemsScanned: number; depth: number; isComplete: boolean }) => void) => {
    const handler = (_: unknown, progress: { scanId: string; currentPath: string; bytesScanned: number; itemsScanned: number; depth: number; isComplete: boolean }) => callback(progress)
    ipcRenderer.on('scan:progress', handler)
    return () => {
      ipcRenderer.removeListener('scan:progress', handler)
    }
  },
  cancelScan: (scanId: string) => ipcRenderer.invoke('scan:cancel', scanId),

  // App version & cleanup history
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),
  getCleanupHistory: () => ipcRenderer.invoke('history:get'),
  clearCleanupHistory: () => ipcRenderer.invoke('history:clear'),

  // Tray -> renderer navigation
  onNavigateTab: (callback: (tab: string) => void) => {
    const handler = (_: unknown, tab: string) => callback(tab)
    ipcRenderer.on('navigate-tab', handler)
    return () => {
      ipcRenderer.removeListener('navigate-tab', handler)
    }
  },
}

contextBridge.exposeInMainWorld('electronAPI', api)

export type ElectronAPI = typeof api

