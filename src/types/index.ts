export interface APFSVolumeInfo {
  name: string
  role: string
  roles: string[]
  capacityInUse: number
  deviceIdentifier: string
  fileVault: boolean
  sealed?: boolean
  mountPoint?: string
  uuid?: string
}

export interface APFSContainerInfo {
  containerReference: string
  capacityCeiling: number
  capacityFree: number
  capacityInUseByVolumes: number
  volumes: APFSVolumeInfo[]
}

export interface DiskInfo {
  mount: string
  filesystem: string
  totalBytes: number
  usedBytes: number
  freeBytes: number
  purgeableBytes?: number
  usedPercentage: number
  isAPFS?: boolean
  systemBytes?: number
  dataBytes?: number
  vmBytes?: number
  prebootBytes?: number
  recoveryBytes?: number
  updateBytes?: number
  containerReference?: string
  checksumTotalUsed?: number
  apfsVolumes?: APFSVolumeInfo[]
}

export interface CleanableItem {
  id: string
  name: string
  path: string
  category: 'cache' | 'log' | 'trash' | 'dev' | 'system'
  sizeBytes: number
  description: string
  removable: boolean
  isDev?: boolean
  subItems?: Array<{
    name: string
    path: string
    sizeBytes: number
  }>
}

export interface AppInfo {
  name: string
  path: string
  sizeBytes: number
  version?: string
  lastModified: number
  icon?: string
  bundleId?: string
  appSupportSizeBytes?: number
  cachesSizeBytes?: number
  totalSizeBytes?: number
}

export interface LargeFileInfo {
  path: string
  name: string
  sizeBytes: number
  lastModified: number
  lastAccessed: number
  extension: string
  isDirectory: boolean
}

export interface DuplicateGroup {
  hash: string
  sizeBytes: number
  files: Array<{
    path: string
    name: string
    lastModified: number
    selectedForDeletion?: boolean
  }>
}

export interface LocalSnapshot {
  id: string
  date: string
}

export interface OrphanedItem {
  id: string
  name: string
  originalAppName: string
  bundleId?: string
  paths: Array<{
    type: 'Application Support' | 'Caches' | 'Containers' | 'Preferences' | 'Saved State' | 'Logs'
    path: string
    sizeBytes: number
  }>
  totalSizeBytes: number
  lastModified: number
  description: string
}

export interface MobileBackupInfo {
  id: string
  deviceName: string
  deviceType: string
  iosVersion: string
  lastBackupDate: string
  backupDateTimestamp: number
  sizeBytes: number
  path: string
  serialNumber?: string
}

export interface StartupItem {
  id: string
  name: string
  label: string
  path: string
  programPath?: string
  runAtLoad: boolean
  type: 'User LaunchAgent' | 'Global LaunchAgent' | 'System LaunchDaemon'
  disabled: boolean
  running?: boolean
  pid?: number
}

export interface ScanProgress {
  category: string
  currentPath?: string
  itemsFound: number
  totalBytesFound: number
  done: boolean
}

export interface CleanResult {
  freedBytes: number
  deletedPaths: string[]
  failedPaths: { path: string; error: string }[]
}

export interface SimilarPhotoItem {
  path: string
  name: string
  sizeBytes: number
  lastModified: number
  previewBase64?: string
  dhash?: string
  selectedForDeletion?: boolean
}

export interface SimilarPhotoGroup {
  id: string
  similarityPercent: number
  totalSizeBytes: number
  photos: SimilarPhotoItem[]
}

export interface DownloadItem {
  id: string
  name: string
  path: string
  sizeBytes: number
  lastModified: number
  category: 'installer' | 'archive' | 'media' | 'document' | 'other'
  extension: string
  ageCategory: 'recent' | 'month' | 'quarter' | 'old'
}

export interface BrowserCacheItem {
  id: string
  browserName: string
  iconName: string
  paths: Array<{
    type: string
    path: string
    sizeBytes: number
  }>
  totalSizeBytes: number
  detected: boolean
}

export interface MessengerCacheItem {
  id: string
  messengerName: string
  iconName: string
  paths: Array<{
    type: string
    path: string
    sizeBytes: number
    safe: boolean
  }>
  totalSizeBytes: number
  detected: boolean
}

export interface SystemMetrics {
  cpuUsagePercentage: number
  cpuCores: number
  cpuModel: string
  totalRamBytes: number
  freeRamBytes: number
  usedRamBytes: number
  ramUsagePercentage: number
  uptimeHours: number
}

export interface StorageCategoryItem {
  id: string
  name: string
  description: string
  sizeBytes: number
  percentageOfUsed: number
  riskLevel: 'safe' | 'review' | 'protected'
  canClean: boolean
  paths: string[]
  tabTarget?: string
  iconName: string
}

export interface StorageBreakdown {
  totalDiskBytes: number
  usedDiskBytes: number
  freeDiskBytes: number
  userFilesBytes: number
  systemDataBytes: number
  unaccountedSystemBytes: number
  systemVolumeBytes?: number
  dataVolumeBytes?: number
  vmVolumeBytes?: number
  otherVolumesBytes?: number
  unaccountedDataBytes?: number
  isAPFS?: boolean
  apfsVolumes?: APFSVolumeInfo[]
  checksumTotalUsed?: number
  categories: StorageCategoryItem[]
  userCategories: Array<{
    name: string
    path: string
    sizeBytes: number
  }>
}

export interface DnsProfile {
  id: string
  name: string
  provider: string
  description: string
  primaryIpv4: string
  secondaryIpv4?: string
  dohUrl?: string
  tags: string[]
  recommended?: boolean
}

export interface DnsStatus {
  activeInterface: string
  currentServers: string[]
  isCustom: boolean
  matchedProfileId?: string
}

export interface TtlProfile {
  id: string
  name: string
  value: number
  description: string
  tags: string[]
  recommended?: boolean
}

export interface TtlStatus {
  /** Текущий IPv4 TTL (net.inet.ip.ttl) */
  ttl: number
  /** Текущий IPv6 Hop Limit (net.inet6.ip6.hlim) */
  hopLimit: number
  /** ID совпавшего TTL-профиля из каталога (ttl-65, ttl-128 и т.д.) */
  matchedProfileId?: string
  /** true — установлен нестандартный TTL (обход DPI активен) */
  isCustom: boolean
}

export interface PurgeRamResult {
  freedBytes: number
  beforeUsedBytes: number
  afterUsedBytes: number
  beforePercentage: number
  afterPercentage: number
}

export type LogLevel = 'info' | 'success' | 'warn' | 'error'

export type LogCategory =
  | 'system'
  | 'disk'
  | 'cleaner'
  | 'apps'
  | 'photos'
  | 'downloads'
  | 'browsers'
  | 'messengers'
  | 'dev'
  | 'dns'
  | 'timemachine'
  | 'startup'
  | 'whitelist'
  | 'duplicates'
  | 'largefiles'
  | 'mobilesync'
  | 'orphaned'
  | 'ui'
  | 'memory'
  | 'cache'
  | 'notification'
  | 'uninstaller'

export interface MemoryDetailedInfo {
  totalRamBytes: number
  freeRamBytes: number
  usedRamBytes: number
  ramUsagePercentage: number
  appMemoryBytes: number
  wiredRamBytes: number
  compressedRamBytes: number
  inactiveRamBytes: number
  purgeableRamBytes: number
  fileBackedBytes: number
  anonymousBytes: number
  swapTotalBytes: number
  swapUsedBytes: number
  swapFreeBytes: number
  swapUsagePercentage: number
  memoryPressure: 'normal' | 'warning' | 'critical'
  memoryPressurePercentage: number
  uptimeHours: number
}

export interface ProcessMemoryInfo {
  pid: number
  ppid: number
  name: string
  command: string
  path: string
  rssBytes: number
  vszBytes: number
  memPercentage: number
  cpuPercentage: number
  user: string
  isApp: boolean
  bundleName: string
  category: 'app' | 'browser' | 'dev' | 'system' | 'electron' | 'media' | 'other'
  isLeakWarning: boolean
  childProcessCount?: number
  totalGroupRssBytes?: number
  children?: ProcessMemoryInfo[]
}

export interface MemoryQuickAction {
  id: string
  title: string
  description: string
  impact: 'high' | 'medium' | 'low'
  risk: 'safe' | 'restart_ui' | 'warning'
  iconName: string
}

export interface MemoryActionResult {
  success: boolean
  message: string
  freedBytes?: number
}


export interface DataFolderItem {
  id: string
  name: string
  path: string
  sizeBytes: number
  itemCount?: number
  isDirectory: boolean
  isSymlink?: boolean
  category: 'users' | 'apps' | 'library' | 'private' | 'system' | 'opt' | 'cache' | 'database' | 'other'
  riskLevel: 'safe' | 'review' | 'protected'
  canClean: boolean
  description?: string
  lastModified?: number
  subItemCount?: number
  percentageOfTotal?: number
  accessible: boolean
}

export interface DataFolderDrilldown {
  currentPath: string
  parentPath: string | null
  totalSizeBytes: number
  itemCount: number
  items: DataFolderItem[]
  breadcrumbs: Array<{ name: string; path: string }>
}

export interface DataVolumeSummary {
  dataVolumePath: string
  totalDataVolumeBytes: number
  freeBytes: number
  totalDiskBytes: number
  scannedRootCategories: DataFolderItem[]
  isAPFS: boolean
  apfsRole?: string
}

export interface LogEntry {
  id: string
  timestamp: number
  level: LogLevel
  category: LogCategory
  message: string
  details?: any
}

export interface AppInstallInfo {
  bundleId: string
  name: string
  version: string
  appPath: string
  appSizeBytes: number
  receiptPaths: string[]
  associatedFiles: AssociatedFile[]
  totalSizeBytes: number
  installSource: 'app-store' | 'developer-id' | 'unsigned' | 'pkg' | 'unknown'
  lastModified: number
}

export interface AssociatedFile {
  path: string
  type: 'app-support' | 'caches' | 'preferences' | 'containers' | 'logs' | 'launch-agent' | 'launch-daemon' | 'saved-state' | 'receipt' | 'other'
  sizeBytes: number
  description: string
  isProtected: boolean
  bundleId?: string
}

export interface UninstallPlan {
  appInfo: AppInstallInfo
  itemsToRemove: AssociatedFile[]
  totalFreedBytes: number
  warnings: string[]
  requiresAdmin: boolean
}

export interface UninstallResult {
  freedBytes: number
  deletedPaths: string[]
  failedPaths: { path: string; error: string }[]
  appName: string
  bundleId: string
}

export interface FullDiskAccessStatus {
  hasFullDiskAccess: boolean
  testedPaths: Array<{
    path: string
    accessible: boolean
    error?: string
  }>
  checkedAt: number
}


