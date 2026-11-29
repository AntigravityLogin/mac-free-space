const { contextBridge, ipcRenderer } = require('electron');

const api = {
  // Storage breakdown ("Where did space go")
  getStorageBreakdown: () => ipcRenderer.invoke('storage:getBreakdown'),

  // Data Volume deep analyzer
  getDataVolumeSummary: () => ipcRenderer.invoke('dataAnalyzer:getSummary'),
  scanDataFolder: (p) => ipcRenderer.invoke('dataAnalyzer:scanFolder', p || '/System/Volumes/Data'),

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

  // Similar photos
  scanSimilarPhotos: (dir, dist) => ipcRenderer.invoke('photos:scanSimilar', dir, dist),

  // Downloads organizer
  scanDownloads: () => ipcRenderer.invoke('downloads:scan'),

  // Browser caches
  scanBrowserCaches: () => ipcRenderer.invoke('browsers:scan'),

  // Messenger caches
  scanMessengerCaches: () => ipcRenderer.invoke('messengers:scan'),

  // Applications
  scanApplications: () => ipcRenderer.invoke('apps:scan'),

  // Uninstaller Pro
  scanInstalledAppsWithDetails: () => ipcRenderer.invoke('uninstaller:scanApps'),
  createUninstallPlan: (appInfo, includeProtected) => ipcRenderer.invoke('uninstaller:createPlan', appInfo, includeProtected),
  executeUninstall: (plan, permanent) => ipcRenderer.invoke('uninstaller:execute', plan, permanent),
  executeBatchUninstall: (plans, permanent) => ipcRenderer.invoke('uninstaller:executeBatch', plans, permanent),

  // Orphaned leftovers
  scanOrphanedItems: () => ipcRenderer.invoke('orphaned:scan'),

  // MobileSync iOS Backups
  scanMobileSyncBackups: () => ipcRenderer.invoke('mobileSync:scan'),

  // Startup Items
  scanStartupItems: () => ipcRenderer.invoke('startup:scan'),
  toggleStartupItem: (p) => ipcRenderer.invoke('startup:toggle', p),
  stopStartupItem: (p, label) => ipcRenderer.invoke('startup:stop', p, label),
  startStartupItem: (p) => ipcRenderer.invoke('startup:start', p),

  // Whitelist
  getWhitelist: () => ipcRenderer.invoke('whitelist:get'),
  addToWhitelist: (p) => ipcRenderer.invoke('whitelist:add', p),
  removeFromWhitelist: (p) => ipcRenderer.invoke('whitelist:remove', p),

  // Smart Clean
  scanSmartClean: () => ipcRenderer.invoke('cleaner:scanSmart'),
  cleanItems: (paths, permanent) => ipcRenderer.invoke('cleaner:clean', paths, permanent),

  // Dev Clean
  scanDevClean: () => ipcRenderer.invoke('dev:scan'),

  // Large Files
  scanLargeFiles: (dir, size) => ipcRenderer.invoke('largeFiles:scan', dir, size),

  // Duplicates
  scanDuplicates: (dir, size) => ipcRenderer.invoke('duplicates:scan', dir, size),

  // System & Time Machine
  listSnapshots: () => ipcRenderer.invoke('system:listSnapshots'),
  deleteSnapshot: (date) => ipcRenderer.invoke('system:deleteSnapshot', date),
  flushDNS: () => ipcRenderer.invoke('system:flushDNS'),
  revealInFinder: (p) => ipcRenderer.invoke('system:revealInFinder', p),
  selectDirectory: () => ipcRenderer.invoke('system:selectDirectory'),

  // Permissions & Full Disk Access (TCC)
  checkPermissions: () => ipcRenderer.invoke('permissions:check'),
  openPrivacySettings: () => ipcRenderer.invoke('permissions:openSettings'),

  // Logging
  getLogs: () => ipcRenderer.invoke('logs:get'),
  clearLogs: () => ipcRenderer.invoke('logs:clear'),
  log: (lvl, cat, msg, d) => ipcRenderer.invoke('logs:add', lvl, cat, msg, d),
  onLogEntry: (cb) => {
    const handler = (_, entry) => cb(entry);
    ipcRenderer.on('log:entry', handler);
    return () => ipcRenderer.removeListener('log:entry', handler);
  }
};

try {
  contextBridge.exposeInMainWorld('electronAPI', api);
} catch (e) {}

window.electronAPI = api;
