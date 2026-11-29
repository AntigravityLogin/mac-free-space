const { contextBridge, ipcRenderer } = require('electron')

const api = {
  // Storage breakdown ("Where did space go")
  getStorageBreakdown: () => ipcRenderer.invoke('storage:getBreakdown'),

  // Data Volume deep analyzer
  getDataVolumeSummary: () => ipcRenderer.invoke('dataAnalyzer:getSummary'),
  scanDataFolder: (targetPath) => ipcRenderer.invoke('dataAnalyzer:scanFolder', targetPath || '/System/Volumes/Data'),

  // RAM purge & metrics
  purgeRAM: () => ipcRenderer.invoke('system:purgeRAM'),
  getSystemMetrics: () => ipcRenderer.invoke('metrics:get'),
  rebuildSpotlight: () => ipcRenderer.invoke('system:rebuildSpotlight'),

  // Deep Memory Analytics & Cleanup
  getDetailedMemoryInfo: () => ipcRenderer.invoke('memory:getDetailedInfo'),
  getProcessesMemory: () => ipcRenderer.invoke('memory:getProcesses'),
  killProcess: (pid, force = false) => ipcRenderer.invoke('memory:killProcess', pid, force),
  killProcessGroup: (pids, force = false) => ipcRenderer.invoke('memory:killProcessGroup', pids, force),
  executeMemoryAction: (actionId) => ipcRenderer.invoke('memory:executeAction', actionId),

  // DNS Manager
  getDnsProfiles: () => ipcRenderer.invoke('dns:getProfiles'),
  getDnsStatus: () => ipcRenderer.invoke('dns:getStatus'),
  applyDns: (profileId) => ipcRenderer.invoke('dns:apply', profileId),

  // AI-DNS (стабильный доступ к Gemini / Antigravity из России)
  getAiDnsProfiles: () => ipcRenderer.invoke('dns:getAiProfiles'),

  // TTL Manager (обход DPI-блокировок: sysctl net.inet.ip.ttl / net.inet6.ip6.hlim)
  getTtlProfiles: () => ipcRenderer.invoke('dns:getTtlProfiles'),
  getTtlStatus: () => ipcRenderer.invoke('dns:getTtlStatus'),
  applyTtl: (profileId) => ipcRenderer.invoke('dns:applyTtl', profileId),

  // Disk metrics
  getDiskUsage: () => ipcRenderer.invoke('disk:getUsage'),

  // Similar photos (perceptual hash)
  scanSimilarPhotos: (searchDir, maxDistance) => ipcRenderer.invoke('photos:scanSimilar', searchDir, maxDistance),

  // Downloads organizer
  scanDownloads: () => ipcRenderer.invoke('downloads:scan'),

  // Browser caches
  scanBrowserCaches: () => ipcRenderer.invoke('browsers:scan'),

  // Messenger caches
  scanMessengerCaches: () => ipcRenderer.invoke('messengers:scan'),

  // Applications
  scanApplications: () => ipcRenderer.invoke('apps:scan'),

  // Orphaned leftovers
  scanOrphanedItems: () => ipcRenderer.invoke('orphaned:scan'),

  // MobileSync iOS Backups
  scanMobileSyncBackups: () => ipcRenderer.invoke('mobileSync:scan'),

  // Startup Items
  scanStartupItems: () => ipcRenderer.invoke('startup:scan'),
  toggleStartupItem: (path) => ipcRenderer.invoke('startup:toggle', path),
  stopStartupItem: (path, label) => ipcRenderer.invoke('startup:stop', path, label),
  startStartupItem: (path) => ipcRenderer.invoke('startup:start', path),

  // Whitelist
  getWhitelist: () => ipcRenderer.invoke('whitelist:get'),
  addToWhitelist: (path) => ipcRenderer.invoke('whitelist:add', path),
  removeFromWhitelist: (path) => ipcRenderer.invoke('whitelist:remove', path),

  // Smart Clean
  scanSmartClean: () => ipcRenderer.invoke('cleaner:scanSmart'),
  cleanItems: (paths, permanent = false) => ipcRenderer.invoke('cleaner:clean', paths, permanent),

  // Dev Clean
  scanDevClean: () => ipcRenderer.invoke('dev:scan'),

  // Large Files
  scanLargeFiles: (scanDir, minSizeBytes) => ipcRenderer.invoke('largeFiles:scan', scanDir, minSizeBytes),

  // Duplicates
  scanDuplicates: (searchDir, minSizeBytes) => ipcRenderer.invoke('duplicates:scan', searchDir, minSizeBytes),

  // System & Time Machine
  listSnapshots: () => ipcRenderer.invoke('system:listSnapshots'),
  deleteSnapshot: (snapshotDate) => ipcRenderer.invoke('system:deleteSnapshot', snapshotDate),
  flushDNS: () => ipcRenderer.invoke('system:flushDNS'),
  revealInFinder: (filePath) => ipcRenderer.invoke('system:revealInFinder', filePath),
  selectDirectory: () => ipcRenderer.invoke('system:selectDirectory'),

  // Permissions & Full Disk Access (TCC)
  checkPermissions: () => ipcRenderer.invoke('permissions:check'),
  openPrivacySettings: () => ipcRenderer.invoke('permissions:openSettings'),

  // Logging
  getLogs: () => ipcRenderer.invoke('logs:get'),
  clearLogs: () => ipcRenderer.invoke('logs:clear'),
  log: (level, category, message, details) => ipcRenderer.invoke('logs:add', level, category, message, details),
  onLogEntry: (callback) => {
    const handler = (_, entry) => callback(entry)
    ipcRenderer.on('log:entry', handler)
    return () => {
      ipcRenderer.removeListener('log:entry', handler)
    }
  },

  // Scan progress & cancellation
  onScanProgress: (callback) => {
    const handler = (_, progress) => callback(progress)
    ipcRenderer.on('scan:progress', handler)
    return () => {
      ipcRenderer.removeListener('scan:progress', handler)
    }
  },
  cancelScan: (scanId) => ipcRenderer.invoke('scan:cancel', scanId),
}

// Expose directly to window
try {
  contextBridge.exposeInMainWorld('electronAPI', api)
} catch {
  // Fallback if contextIsolation is off
  window.electronAPI = api
}
