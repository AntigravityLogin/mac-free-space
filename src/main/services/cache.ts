import { logger } from './logger'

/**
 * In-memory cache with TTL support for scan results.
 * Reduces repeated expensive operations (du, diskutil, etc.) when switching tabs.
 */

interface CacheEntry<T> {
  data: T
  timestamp: number
  ttl: number
}

class ScanCache {
  private cache = new Map<string, CacheEntry<any>>()
  /** Promises for computations currently in flight — concurrent callers share one run. */
  private inFlight = new Map<string, Promise<unknown>>()
  private defaultTTL = 30000 // 30 seconds default

  /**
   * Get cached data if valid, otherwise return null
   */
  get<T>(key: string): T | null {
    const entry = this.cache.get(key)
    if (!entry) return null

    const now = Date.now()
    if (now - entry.timestamp > entry.ttl) {
      this.cache.delete(key)
      logger.info('cache', `Cache expired for key: ${key}`)
      return null
    }

    return entry.data as T
  }

  /**
   * Store data in cache with optional custom TTL
   */
  set<T>(key: string, data: T, ttl?: number): void {
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      ttl: ttl ?? this.defaultTTL
    })
    logger.info('cache', `Cache set for key: ${key} (TTL: ${ttl ?? this.defaultTTL}ms)`)
  }

  /**
   * Invalidate specific cache key
   */
  invalidate(key: string): boolean {
    const deleted = this.cache.delete(key)
    if (deleted) {
      logger.info('cache', `Cache invalidated: ${key}`)
    }
    return deleted
  }

  /**
   * Invalidate all cache entries matching a prefix
   */
  invalidatePrefix(prefix: string): number {
    let count = 0
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key)
        count++
      }
    }
    if (count > 0) {
      logger.info('cache', `Invalidated ${count} cache entries with prefix: ${prefix}`)
    }
    return count
  }

  /**
   * Clear all cache
   */
  clear(): void {
    const size = this.cache.size
    this.cache.clear()
    logger.info('cache', `Cache cleared (${size} entries)`)
  }

  /**
   * Get cache stats for debugging
   */
  getStats(): { size: number; keys: string[] } {
    return {
      size: this.cache.size,
      keys: Array.from(this.cache.keys())
    }
  }

  /**
   * Set default TTL for new entries
   */
  setDefaultTTL(ttl: number): void {
    this.defaultTTL = ttl
  }

  getInFlight<T>(key: string): Promise<T> | undefined {
    return this.inFlight.get(key) as Promise<T> | undefined
  }

  setInFlight(key: string, promise: Promise<unknown>): void {
    this.inFlight.set(key, promise)
  }

  clearInFlight(key: string): void {
    this.inFlight.delete(key)
  }
}

// Singleton instance
export const scanCache = new ScanCache()

// Cache key constants
export const CACHE_KEYS = {
  DISK_USAGE: 'disk:usage',
  STORAGE_BREAKDOWN: 'disk:storage-breakdown',
  DATA_VOLUME_SUMMARY: 'disk:data-volume-summary',
  DATA_FOLDER: (path: string) => `disk:data-folder:${path}`,
  SMART_CLEAN: 'cleaner:smart-clean',
  DEV_CLEAN: 'dev:clean',
  BROWSER_CACHES: 'browsers:caches',
  MESSENGER_CACHES: 'messengers:caches',
  APPLICATIONS: 'apps:list',
  ORPHANED: 'orphaned:items',
  MOBILE_SYNC: 'mobilesync:backups',
  STARTUP_ITEMS: 'startup:items',
  SIMILAR_PHOTOS: (dir?: string) => `photos:similar:${dir || 'default'}`,
  DOWNLOADS: 'downloads:items',
  LARGE_FILES: (dir?: string, minSize?: number) => `large-files:${dir || 'default'}:${minSize || 50}`,
  DUPLICATES: (dir?: string, minSize?: number) => `duplicates:${dir || 'default'}:${minSize || 512}`,
  SYSTEM_METRICS: 'metrics:system',
  MEMORY_INFO: 'memory:detailed',
  PROCESSES: 'memory:processes',
  DNS_STATUS: 'dns:status',
  TTL_STATUS: 'dns:ttl-status',
  SNAPSHOTS: 'timemachine:snapshots'
} as const

// TTL presets (in milliseconds)
export const CACHE_TTL = {
  SHORT: 10000,       // 10s - for real-time metrics
  MEDIUM: 30000,      // 30s - default for scans
  LONG: 60000,        // 1m - for heavy scans
  VERY_LONG: 300000   // 5m - for rarely changing data
} as const

/**
 * Wrapper function to add caching to any async function.
 * Concurrent calls for the same key share a single in-flight computation
 * (previously every parallel caller re-ran heavy du/diskutil scans).
 */
export async function withCache<T>(
  key: string,
  fn: () => Promise<T>,
  ttl?: number
): Promise<T> {
  const cached = scanCache.get<T>(key)
  if (cached !== null) {
    return cached
  }

  const pending = scanCache.getInFlight<T>(key)
  if (pending) return pending

  const promise = (async () => {
    try {
      const result = await fn()
      scanCache.set(key, result, ttl)
      return result
    } finally {
      scanCache.clearInFlight(key)
    }
  })()
  scanCache.setInFlight(key, promise)
  return promise
}

/**
 * Invalidate caches related to disk/cleaner operations
 * Called after successful cleanup actions
 */
export function invalidateDiskCaches(): void {
  scanCache.invalidatePrefix('disk:')
  scanCache.invalidatePrefix('cleaner:')
  scanCache.invalidatePrefix('dev:')
  scanCache.invalidatePrefix('browsers:')
  scanCache.invalidatePrefix('messengers:')
  scanCache.invalidatePrefix('apps:')
  scanCache.invalidatePrefix('orphaned:')
  scanCache.invalidatePrefix('mobilesync:')
  scanCache.invalidatePrefix('photos:')
  scanCache.invalidatePrefix('downloads:')
  scanCache.invalidatePrefix('large-files:')
  scanCache.invalidatePrefix('duplicates:')
  scanCache.invalidatePrefix('metrics:')
  scanCache.invalidatePrefix('memory:')
  scanCache.invalidatePrefix('dns:')
  scanCache.invalidatePrefix('timemachine:')
  logger.info('cache', 'All disk-related caches invalidated after cleanup')
}

/**
 * Invalidate only specific scan caches (for "Refresh" button)
 */
export function invalidateScanCaches(): void {
  scanCache.invalidatePrefix('disk:')
  scanCache.invalidatePrefix('cleaner:')
  scanCache.invalidatePrefix('dev:')
  scanCache.invalidatePrefix('browsers:')
  scanCache.invalidatePrefix('messengers:')
  scanCache.invalidatePrefix('apps:')
  scanCache.invalidatePrefix('orphaned:')
  scanCache.invalidatePrefix('mobilesync:')
  scanCache.invalidatePrefix('photos:')
  scanCache.invalidatePrefix('downloads:')
  scanCache.invalidatePrefix('large-files:')
  scanCache.invalidatePrefix('duplicates:')
  logger.info('cache', 'Scan caches invalidated (manual refresh)')
}