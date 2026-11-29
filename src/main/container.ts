/**
 * Simple Dependency Injection Container for MacFreeSpace services
 * Provides loose coupling between services and makes testing easier
 */

// Service interfaces (tokens)
export interface DiskService {
  getDiskUsage(): Promise<any>
  // getSystemMetrics is in sysMetrics, not disk
}

export interface MemoryService {
  getDetailedMemoryInfo(): Promise<any>
  getProcessesMemory(): Promise<any>
  killProcess(pid: number, force?: boolean): Promise<any>
  killProcessGroup(pids: number[], force?: boolean): Promise<any>
  executeMemoryAction(actionId: string): Promise<any>
}

export interface NotificationService {
  show(options: { title: string; body: string; silent?: boolean; urgency?: 'normal' | 'critical' | 'low' }): void
  showCleanupComplete(freedBytes: number, itemCount: number): void
  showScanComplete(scanType: string, itemCount: number): void
  showError(title: string, message: string): void
  showWarning(title: string, message: string): void
  setEnabled(enabled: boolean): void
  isEnabled(): boolean
}

export interface CleanerService {
  scanSmartCleanItems(): Promise<any[]>
  cleanItems(paths: string[], permanent: boolean): Promise<any>
  scanDevCleanItems(): Promise<any[]>
  scanBrowserCaches(): Promise<any[]>
  scanMessengerCaches(): Promise<any[]>
  scanOrphanedItems(): Promise<any[]>
  scanMobileSyncBackups(): Promise<any[]>
  scanStartupItems(): Promise<any[]>
  scanInstalledApplications(): Promise<any[]>
  scanSimilarPhotos(searchDir?: string, maxDistance?: number): Promise<any>
  scanDownloadsFolder(): Promise<any[]>
  scanLargeFiles(scanDir?: string, minSizeBytes?: number): Promise<any[]>
  findDuplicateFiles(searchDir?: string, minSizeBytes?: number): Promise<any[]>
}

export interface ScannerService {
  getDirectorySize(dirPath: string, options?: any): Promise<any>
  findLargeFiles(root: string, minSize: number, options?: any): Promise<any[]>
  findDuplicates(root: string, minSize: number, options?: any): Promise<any[]>
  scanDirectoryChildren(dirPath: string, options?: any): Promise<any[]>
}

export interface StorageService {
  calculateStorageBreakdown(): Promise<any>
  getDataVolumeSummary(): Promise<any>
  scanDataFolder(folderPath: string): Promise<any>
}

export interface DNSService {
  getDnsProfiles(): any[]
  getAiDnsProfiles(): any[]
  getTtlProfiles(): any[]
  getDnsStatus(): Promise<any>
  applyDns(profileId: string | null): Promise<any>
  getTtlStatus(): Promise<any>
  applyTtl(profileId: string): Promise<any>
  flushDNS(): Promise<any>
}

export interface SystemService {
  listSnapshots(): Promise<any[]>
  deleteSnapshot(date: string): Promise<any>
  rebuildSpotlight(): Promise<any>
  purgeRAM(): Promise<any>
  revealInFinder(path: string): void
  selectDirectory(): Promise<string | null>
}

export interface PermissionsService {
  checkFullDiskAccess(): Promise<any>
  openFullDiskAccessSettings(): Promise<any>
}

export interface LoggerService {
  getLogs(): any[]
  clearLogs(): void
  add(level: string, category: string, message: string, details?: any): any
  info(category: string, message: string, details?: any): any
  success(category: string, message: string, details?: any): any
  warn(category: string, message: string, details?: any): any
  error(category: string, message: string, details?: any): any
}

export interface CacheService {
  getStats(): any
  invalidateScans(): void
  invalidateAll(): void
}

/** All available service tokens */
export const ServiceTokens = {
  disk: 'disk',
  memory: 'memory',
  cleaner: 'cleaner',
  scanner: 'scanner',
  storage: 'storage',
  dns: 'dns',
  system: 'system',
  permissions: 'permissions',
  logger: 'logger',
  cache: 'cache',
  notifications: 'notifications',
  uninstaller: 'uninstaller',
} as const

export type ServiceToken = typeof ServiceTokens[keyof typeof ServiceTokens]

/** Service factory type */
export type ServiceFactory<T> = (container: Container) => T

// Static imports of all services to ensure they are bundled by Vite
import { getDiskUsage } from './services/disk'
import { purgeMemory, rebuildSpotlightIndex } from './services/sysMetrics'
import {
  getDetailedMemoryInfo,
  getProcessesMemory,
  killProcess,
  killProcessGroup,
  executeMemoryAction
} from './services/memory'
import { scanSmartCleanItems, cleanItems } from './services/cleaner'
import { scanDevCleanItems } from './services/devClean'
import { scanBrowserCaches } from './services/browsers'
import { scanMessengerCaches } from './services/messengers'
import { scanOrphanedItems } from './services/orphaned'
import { scanMobileSyncBackups } from './services/mobileSync'
import { scanStartupItems } from './services/startup'
import { scanInstalledApplications } from './services/applications'
import { scanSimilarPhotos } from './services/similarPhotos'
import { scanDownloadsFolder } from './services/downloads'
import { scanLargeFiles } from './services/largeFiles'
import { findDuplicateFiles } from './services/duplicates'
import { directoryScanner } from './services/scanner'
import { calculateStorageBreakdown } from './services/storageBreakdown'
import { getDataVolumeSummary, scanDataFolder } from './services/dataAnalyzer'
import { DNS_PROFILES, AI_DNS_PROFILES, TTL_PROFILES, getCurrentDnsStatus, applyDnsProfile, getCurrentTtl, applyTtlProfile } from './services/dnsManager'
import { listLocalSnapshots, deleteLocalSnapshot, revealInFinder, openDirectoryPicker, flushDNS } from './services/system'
import { checkFullDiskAccess, openFullDiskAccessSettings } from './services/permissions'
import { logger } from './services/logger'
import { scanCache, invalidateScanCaches, invalidateDiskCaches } from './services/cache'
import { notificationService } from './services/notifications'
import { scanInstalledAppsWithDetails, createUninstallPlan, executeUninstall, executeBatchUninstall } from './services/uninstaller'

/**
 * Simple DI Container
 */
export class Container {
  private services = new Map<ServiceToken, any>()
  private factories = new Map<ServiceToken, ServiceFactory<any>>()
  private singletons = new Set<ServiceToken>()

  /**
   * Register a service factory (singleton by default)
   */
  register<T>(token: ServiceToken, factory: ServiceFactory<T>, singleton = true): void {
    this.factories.set(token, factory)
    if (singleton) {
      this.singletons.add(token)
    }
  }

  /**
   * Register an already instantiated service
   */
  registerInstance<T>(token: ServiceToken, instance: T): void {
    this.services.set(token, instance)
  }

  /**
   * Get a service instance (creates if not exists)
   */
  get<T>(token: ServiceToken): T {
    // Return existing instance if singleton
    if (this.services.has(token)) {
      return this.services.get(token)
    }

    // Create from factory
    const factory = this.factories.get(token)
    if (!factory) {
      throw new Error(`Service not registered: ${token}`)
    }

    const instance = factory(this)

    if (this.singletons.has(token)) {
      this.services.set(token, instance)
    }

    return instance
  }

  /**
   * Check if service is registered
   */
  has(token: ServiceToken): boolean {
    return this.factories.has(token) || this.services.has(token)
  }

  /**
   * Remove a service (useful for testing)
   */
  remove(token: ServiceToken): void {
    this.services.delete(token)
  }

  /**
   * Clear all services
   */
  clear(): void {
    this.services.clear()
  }
}

/** Global container instance */
export const container = new Container()

/**
 * Initialize all services in the container
 * Call this once at application startup
 */
export function initializeContainer(): Container {
  // Register core services as instances (already singletons)
  container.registerInstance(ServiceTokens.logger, logger)
  container.registerInstance(ServiceTokens.cache, {
    getStats: () => scanCache.getStats(),
    invalidateScans: invalidateScanCaches,
    invalidateAll: invalidateDiskCaches,
  })
  container.registerInstance(ServiceTokens.notifications, notificationService)

  // Register disk service
  container.register(ServiceTokens.disk, () => ({
    getDiskUsage,
    // getSystemMetrics is from sysMetrics, not disk
  }))

  // Register system metrics service (for disk service)
  container.register(ServiceTokens.system, () => ({
    listSnapshots: listLocalSnapshots,
    deleteSnapshot: deleteLocalSnapshot,
    rebuildSpotlight: rebuildSpotlightIndex,
    purgeRAM: purgeMemory,
    revealInFinder,
    selectDirectory: openDirectoryPicker,
  }))

  // Register memory service (using new modular memory service)
  container.register(ServiceTokens.memory, () => ({
    getDetailedMemoryInfo,
    getProcessesMemory,
    killProcess,
    killProcessGroup,
    executeMemoryAction,
  }))

  // Register cleaner service
  container.register(ServiceTokens.cleaner, () => ({
    scanSmartCleanItems,
    cleanItems,
    scanDevCleanItems,
    scanBrowserCaches,
    scanMessengerCaches,
    scanOrphanedItems,
    scanMobileSyncBackups,
    scanStartupItems,
    scanApplications: scanInstalledApplications,
    scanSimilarPhotos,
    scanDownloadsFolder,
    scanLargeFiles,
    findDuplicates: findDuplicateFiles,
  }))

  // Register uninstaller service
  container.register('uninstaller' as any, () => ({
    scanInstalledAppsWithDetails,
    createUninstallPlan,
    executeUninstall,
    executeBatchUninstall,
  }))

  // Register scanner service
  container.register(ServiceTokens.scanner, () => directoryScanner)

  // Register storage service
  container.register(ServiceTokens.storage, () => ({
    calculateStorageBreakdown,
    getDataVolumeSummary,
    scanDataFolder,
  }))

  // Register DNS service
  container.register(ServiceTokens.dns, () => ({
    getDnsProfiles: () => DNS_PROFILES,
    getAiDnsProfiles: () => AI_DNS_PROFILES,
    getTtlProfiles: () => TTL_PROFILES,
    getDnsStatus: getCurrentDnsStatus,
    applyDns: applyDnsProfile,
    getTtlStatus: getCurrentTtl,
    applyTtl: applyTtlProfile,
    flushDNS,
  }))

  // Register permissions service
  container.register(ServiceTokens.permissions, () => ({
    checkFullDiskAccess,
    openFullDiskAccessSettings,
  }))

  return container
}

/**
 * Helper to get a service with type inference
 */
export function getService<T>(token: ServiceToken): T {
  return container.get<T>(token)
}