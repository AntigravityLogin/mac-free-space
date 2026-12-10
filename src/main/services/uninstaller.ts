import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { AppInstallInfo, AssociatedFile, UninstallPlan, UninstallResult } from '../../types'
import { logger } from './logger'
import { validateCleanPath, getDirectorySize } from './cleaner'
import { adminRmScript } from './pathSafety'
import { isPathWhitelisted } from './whitelist'
import { recordCleanup } from './history'
import { CACHE_KEYS, CACHE_TTL, scanCache } from './cache'
import * as fsSync from 'fs'

const execFileAsync = promisify(execFile)

// Worker pool for parallel processing: fixed worker count, results in input order.
const MAX_CONCURRENT = 8
export async function parallelMap<T, R>(items: T[], fn: (item: T) => Promise<R>, concurrency = MAX_CONCURRENT): Promise<R[]> {
  const results = new Array<R>(items.length)
  const limit = Math.max(1, Math.min(concurrency, items.length || 1))
  let nextIndex = 0

  async function worker(): Promise<void> {
    while (nextIndex < items.length) {
      const idx = nextIndex++
      results[idx] = await fn(items[idx])
    }
  }

  await Promise.all(Array.from({ length: limit }, () => worker()))
  return results
}

// Batch read all Info.plist files at once using parallel plutil calls
async function readBundleIds(appPaths: string[]): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>()
  
  await parallelMap(appPaths, async (appPath) => {
    try {
      const infoPlist = path.join(appPath, 'Contents/Info.plist')
      const { stdout } = await execFileAsync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', infoPlist])
      result.set(appPath, stdout.trim() || null)
    } catch {
      result.set(appPath, null)
    }
  })
  
  return result
}

async function readAppVersions(appPaths: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  
  await parallelMap(appPaths, async (appPath) => {
    try {
      const infoPlist = path.join(appPath, 'Contents/Info.plist')
      const { stdout } = await execFileAsync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', infoPlist])
      result.set(appPath, stdout.trim() || 'Unknown')
    } catch {
      result.set(appPath, 'Unknown')
    }
  })
  
  return result
}

// Single pkgutil --pkgs call, cached
let pkgListCache: string[] | null = null
let pkgListCacheTime = 0
const PKG_LIST_TTL = 60000 // 1 minute

async function getAllPkgIds(): Promise<string[]> {
  const now = Date.now()
  if (pkgListCache && now - pkgListCacheTime < PKG_LIST_TTL) {
    return pkgListCache
  }
  
  try {
    const { stdout } = await execFileAsync('pkgutil', ['--pkgs'])
    pkgListCache = stdout.trim().split('\n').filter(Boolean)
    pkgListCacheTime = now
    return pkgListCache
  } catch {
    pkgListCache = []
    pkgListCacheTime = now
    return []
  }
}

// Batch check codesign for multiple apps
async function checkCodesignBatch(appPaths: string[]): Promise<Map<string, 'app-store' | 'developer-id' | 'unknown'>> {
  const result = new Map<string, 'app-store' | 'developer-id' | 'unknown'>()
  
  await parallelMap(appPaths, async (appPath) => {
    try {
      const { stdout } = await execFileAsync('codesign', ['-dv', appPath])
      if (stdout.includes('Developer ID Application') || stdout.includes('Developer ID Installer')) {
        result.set(appPath, 'developer-id')
      } else if (stdout.includes('Authority=Apple Root CA') || stdout.includes('Authority=Apple')) {
        result.set(appPath, 'app-store')
      } else {
        result.set(appPath, 'unknown')
      }
    } catch {
      result.set(appPath, 'unknown')
    }
  })
  
  return result
}

// Fast directory scan - single pass per directory, build index
interface DirIndex {
  [dirPath: string]: Map<string, { fullPath: string; isDir: boolean }>
}

async function buildDirIndexes(): Promise<DirIndex> {
  const home = os.homedir()
  const indexes: DirIndex = {}
  
  const scanDirs = [
    'Library/Application Support',
    'Library/Caches',
    'Library/Preferences',
    'Library/Containers',
    'Library/Logs',
    'Library/Saved Application State',
  ]
  
  await Promise.all(scanDirs.map(async (relPath) => {
    const basePath = path.join(home, relPath)
    try {
      const entries = await fs.readdir(basePath, { withFileTypes: true })
      const map = new Map<string, { fullPath: string; isDir: boolean }>()
      for (const entry of entries) {
        if (!entry.name.startsWith('.')) {
          map.set(entry.name.toLowerCase(), { fullPath: path.join(basePath, entry.name), isDir: entry.isDirectory() })
        }
      }
      indexes[basePath] = map
    } catch {
      indexes[basePath] = new Map()
    }
  }))
  
  return indexes
}

// Fast LaunchAgents/Daemons index
async function buildLaunchIndexes(): Promise<Map<string, { fullPath: string; type: 'launch-agent' | 'launch-daemon'; label: string }>> {
  const index = new Map<string, { fullPath: string; type: 'launch-agent' | 'launch-daemon'; label: string }>()
  
  const launchDirs = [
    { path: '/Library/LaunchAgents', type: 'launch-agent' as const },
    { path: '/Library/LaunchDaemons', type: 'launch-daemon' as const },
    { path: '/System/Library/LaunchAgents', type: 'launch-agent' as const },
    { path: '/System/Library/LaunchDaemons', type: 'launch-daemon' as const },
  ]
  
  await Promise.all(launchDirs.map(async ({ path: launchDir, type }) => {
    try {
      const entries = await fs.readdir(launchDir)
      for (const entry of entries) {
        if (entry.endsWith('.plist')) {
          const fullPath = path.join(launchDir, entry)
          try {
            const { stdout } = await execFileAsync('plutil', ['-extract', 'Label', 'raw', fullPath])
            const label = stdout.trim()
            if (label) {
              index.set(label.toLowerCase(), { fullPath, type, label })
            }
          } catch {
            // Skip unreadable plist
          }
        }
      }
    } catch {
      // Directory doesn't exist
    }
  }))
  
  return index
}

//// Fast receipt lookup using pre-built pkg list
//// async function _findReceiptsFast(bundleId: string, allPkgIds: string[]): Promise<string[]> {
//  const receipts: string[] = []
//  const bundleIdLower = bundleId.toLowerCase()
//  
//  for (const pkg of allPkgIds) {
//    const pkgLower = pkg.toLowerCase()
//    if (pkgLower.includes(bundleIdLower) || bundleIdLower.includes(pkgLower.replace(/[^a-z0-9.]/g, ''))) {
//      try {
//        const { stdout } = await execFileAsync('pkgutil', ['--pkg-info', pkg])
//        const match = stdout.match(/location:\s*(.+)/)
//        if (match) receipts.push(match[1].trim())
//      } catch {
//        // Ignore
//      }
//    }
//  }
//  
//  const receiptDirs = ['/Library/Receipts', '/private/var/db/receipts']
//  for (const dir of receiptDirs) {
//    try {
//      const entries = await fs.readdir(dir)
//      for (const entry of entries) {
//        const entryLower = entry.toLowerCase().replace(/\.(plist|bom)$/, '')
//        if (entryLower.includes(bundleIdLower) || bundleIdLower.includes(entryLower)) {
//          receipts.push(path.join(dir, entry))
//        }
//      }
//    } catch {
//      // Ignore
//    }
//  }
//  
//  return receipts
//}

// Match associated files using pre-built indexes (no fs.readdir per app!)
function matchAssociatedFiles(
  bundleId: string,
  appName: string,
  dirIndexes: DirIndex,
  launchIndex: Map<string, { fullPath: string; type: 'launch-agent' | 'launch-daemon'; label: string }>,
  allPkgIds: string[]
): AssociatedFile[] {
  const files: AssociatedFile[] = []
  const bundleIdLower = bundleId.toLowerCase()
  const appNameLower = appName.toLowerCase().replace(/\.app$/, '')
  
  // Generate search terms from bundle ID and app name
  const searchTerms = generateSearchTerms(bundleIdLower, appNameLower)
  
  const scanDirs = [
    { key: path.join(os.homedir(), 'Library/Application Support'), type: 'app-support' as const, desc: 'Application Support', deep: true },
    { key: path.join(os.homedir(), 'Library/Caches'), type: 'caches' as const, desc: 'Caches', deep: true },
    { key: path.join(os.homedir(), 'Library/Preferences'), type: 'preferences' as const, desc: 'Preferences', deep: false },
    { key: path.join(os.homedir(), 'Library/Containers'), type: 'containers' as const, desc: 'Containers (Sandbox)', deep: true },
    { key: path.join(os.homedir(), 'Library/Logs'), type: 'logs' as const, desc: 'Logs', deep: false },
    { key: path.join(os.homedir(), 'Library/Saved Application State'), type: 'saved-state' as const, desc: 'Saved State', deep: false },
  ]
  
  for (const { key, type, desc, deep } of scanDirs) {
    const index = dirIndexes[key]
    if (!index) continue
    
    // First pass: direct matches at top level
    for (const [entryNameLower, { fullPath }] of index) {
      const match = searchTerms.some(term => entryNameLower.includes(term))
      if (match) {
        files.push({
          path: fullPath,
          type,
          sizeBytes: -1,
          description: `${desc}: ${path.basename(fullPath)}`,
          isProtected: isProtectedBundleId(bundleId),
          bundleId,
        })
      }
    }
    
    // Second pass: deep search for known patterns (Chrome, Safari, etc.)
    if (deep) {
      const deepMatches = findDeepMatches(index, searchTerms, key, type, desc, bundleId)
      files.push(...deepMatches)
    }
  }
  
  // Launch agents/daemons
  for (const [labelLower, { fullPath, type, label }] of launchIndex) {
    // Skip if protected system path or bundle id
    if (isProtectedPath(fullPath)) continue

    // Strict matching: label or filename must contain unique app identifier parts (not just generic terms)
    const labelMatch = searchTerms.some(term => {
      if (term.length <= 3) return false // prevent short term false positives
      return labelLower.includes(term) || path.basename(fullPath).toLowerCase().includes(term)
    })

    if (labelMatch) {
      files.push({
        path: fullPath,
        type,
        sizeBytes: -1,
        description: `Launch ${type === 'launch-daemon' ? 'Daemon' : 'Agent'}: ${path.basename(fullPath)}`,
        isProtected: isProtectedBundleId(bundleId) || isProtectedPath(fullPath),
        bundleId: label,
      })
    }
  }
  
  // Receipts (fast, no execFileAsync per app)
  const receipts = findReceiptsFastSync(bundleId, allPkgIds)
  for (const receipt of receipts) {
    files.push({
      path: receipt,
      type: 'receipt',
      sizeBytes: -1,
      description: `Install Receipt: ${path.basename(receipt)}`,
      isProtected: false,
      bundleId,
    })
  }
  
  return files
}

// Generate search terms from bundle ID and app name
function generateSearchTerms(bundleIdLower: string, appNameLower: string): string[] {
  const terms = new Set<string>()
  
  // Ignore overly generic terms that match system components
  const genericTerms = new Set(['com', 'net', 'org', 'io', 'app', 'apple', 'system', 'helper', 'proxy', 'daemon', 'agent'])

  // Add full bundle ID if not too generic
  if (bundleIdLower && bundleIdLower.length > 3) {
    terms.add(bundleIdLower)
  }
  
  // Add app name (without .app)
  if (appNameLower && appNameLower.length > 2 && !genericTerms.has(appNameLower)) {
    terms.add(appNameLower)
  }
  
  // Add bundle ID parts (e.g., "com.databridges-privacy.v2RayTun" -> "databridges-privacy", "v2raytun")
  const bundleParts = bundleIdLower.split('.').filter(p => p.length > 2 && !genericTerms.has(p))
  for (const part of bundleParts) {
    terms.add(part)
  }
  
  // Add app name parts
  const nameParts = appNameLower.split(/[\s\-_.]+/).filter(p => p.length > 2 && !genericTerms.has(p))
  for (const part of nameParts) {
    terms.add(part)
  }
  
  return Array.from(terms).filter(t => t.length > 2)
}

// Deep search for known subdirectory patterns
function findDeepMatches(
  index: Map<string, { fullPath: string }>,
  searchTerms: string[],
  _baseKey: string,
  type: AssociatedFile['type'],
  desc: string,
  bundleId: string
): AssociatedFile[] {
  const matches: AssociatedFile[] = []
  
  // For each top-level entry, check if it's a known vendor directory that might contain our app
  for (const [entryNameLower, { fullPath }] of index) {
    // Skip if already matched at top level
    if (searchTerms.some(term => entryNameLower.includes(term))) continue
    
    // Check if this is a known vendor directory that might contain subdirectories for our app
    const isKnownVendor = ['google', 'microsoft', 'mozilla', 'adobe', 'apple', 'yandex', 'brave', 'electron', 'jetbrains', 'docker', 'vscode', 'cursor', 'slack', 'discord', 'telegram', 'whatsapp', 'viber', 'zoom'].some(v => entryNameLower.includes(v))
    
    if (isKnownVendor) {
      // Try to find matching subdirectories
      try {
        const subEntries = fsSync.readdirSync(fullPath, { withFileTypes: true })
        for (const subEntry of subEntries) {
          if (subEntry.isDirectory() && !subEntry.name.startsWith('.')) {
            const subNameLower = subEntry.name.toLowerCase()
            if (searchTerms.some(term => subNameLower.includes(term))) {
              const subPath = path.join(fullPath, subEntry.name)
              matches.push({
                path: subPath,
                type,
                sizeBytes: -1,
                description: `${desc}: ${entryNameLower}/${subEntry.name}`,
                isProtected: isProtectedBundleId(bundleId),
                bundleId,
              })
            }
          }
        }
      } catch {
        // Ignore permission errors
      }
    }
    
    // Also check for Containers pattern: ~/Library/Containers/com.bundle.id/Data/Library/...
    if (type === 'containers') {
      // ONLY check if the container itself matches the app's search terms!
      const matchesContainer = searchTerms.some(term => entryNameLower.includes(term))
      if (!matchesContainer) continue

      const containerDataPath = path.join(fullPath, 'Data', 'Library')
      try {
        if (fsSync.existsSync(containerDataPath)) {
          const dataEntries = fsSync.readdirSync(containerDataPath, { withFileTypes: true })
          for (const dataEntry of dataEntries) {
            if (dataEntry.isDirectory()) {
              const dataNameLower = dataEntry.name.toLowerCase()
              if (['caches', 'preferences', 'application support', 'logs', 'saved application state'].some(d => dataNameLower.includes(d))) {
                const dataPath = path.join(containerDataPath, dataEntry.name)
                matches.push({
                  path: dataPath,
                  type,
                  sizeBytes: -1,
                  description: `${desc} (Container): ${entryNameLower}/Data/Library/${dataEntry.name}`,
                  isProtected: isProtectedBundleId(bundleId),
                  bundleId,
                })
              }
            }
          }
        }
      } catch {
        // Ignore
      }
    }
  }
  
  return matches
}

// Sync version for fast path
function findReceiptsFastSync(bundleId: string, allPkgIds: string[]): string[] {
  const receipts: string[] = []
  const bundleIdLower = bundleId.toLowerCase()
  
  for (const pkg of allPkgIds) {
    const pkgLower = pkg.toLowerCase()
    if (pkgLower.includes(bundleIdLower) || bundleIdLower.includes(pkgLower.replace(/[^a-z0-9.]/g, ''))) {
      receipts.push(`/Library/Receipts/${pkg}.plist`)
      receipts.push(`/private/var/db/receipts/${pkg}.bom`)
    }
  }
  
  return receipts.filter(p => fsSync.existsSync(p))
}

// Lazy size computation - only when user expands item
export async function computeSizes(files: AssociatedFile[]): Promise<AssociatedFile[]> {
  await Promise.all(files.map(async (file) => {
    if (file.sizeBytes === -1) {
      try {
        file.sizeBytes = await getDirectorySize(file.path, file.type === 'receipt' ? 0 : 3)
      } catch {
        file.sizeBytes = 0
      }
    }
  }))
  return files
}

// Known system bundle IDs to protect
const PROTECTED_BUNDLE_IDS = new Set([
  'com.apple.',
  'com.apple.finder',
  'com.apple.dock',
  'com.apple.systempreferences',
  'com.apple.appstore',
  'com.apple.safari',
  'com.apple.mail',
  'com.apple.calendar',
  'com.apple.contacts',
  'com.apple.photos',
  'com.apple.messages',
  'com.apple.facetime',
  'com.apple.preview',
  'com.apple.textedit',
  'com.apple.console',
  'com.apple.terminal',
  'com.apple.activitymonitor',
  'com.apple.diskutility',
  'com.apple.keychainaccess',
  'com.apple.systemuiserver',
  'com.apple.windowserver',
  'com.apple.launchd',
  'com.apple.cfprefsd',
  'com.apple.distnoted',
  'com.apple.notificationcenterui',
])

// Strict protection for system plists and external app helpers
const PROTECTED_SYSTEM_PATHS = new Set([
  '/Library/LaunchDaemons/bootps.plist',
  '/Library/LaunchDaemons/com.apple.',
  '/System/Library/LaunchDaemons/',
  '/System/Library/LaunchAgents/',
])

function isProtectedPath(filePath: string): boolean {
  const lower = filePath.toLowerCase()
  if (lower.includes('/system/library/') || lower.includes('/library/launchdaemons/bootps.plist')) {
    return true
  }
  for (const p of PROTECTED_SYSTEM_PATHS) {
    if (lower.startsWith(p.toLowerCase())) {
      return true
    }
  }
  return false
}

function isProtectedBundleId(bundleId: string): boolean {
  const lower = bundleId.toLowerCase()
  if (lower.startsWith('com.apple.')) return true
  return Array.from(PROTECTED_BUNDLE_IDS).some(protectedId => lower.startsWith(protectedId.toLowerCase()))
}

// AppInstallInfo / AssociatedFile / UninstallPlan / UninstallResult are defined
// once in src/types/index.ts and imported above. Do not redefine them here.

// Main scan function - heavily optimized
export async function scanInstalledAppsWithDetails(): Promise<AppInstallInfo[]> {
  const cacheKey = CACHE_KEYS.APPLICATIONS
  const cached = scanCache.get<AppInstallInfo[]>(cacheKey)
  if (cached) {
    logger.info('uninstaller', `Cache hit: ${cached.length} applications`)
    return cached
  }
  
  logger.info('uninstaller', 'Scanning installed applications (optimized)...')
  const startTime = Date.now()
  
  // 1. Collect all .app paths
  const appDirs = [
    '/Applications',
    '/System/Applications',
    path.join(os.homedir(), 'Applications'),
  ]
  
  const allAppPaths: string[] = []
  for (const appDir of appDirs) {
    try {
      const entries = await fs.readdir(appDir, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.isDirectory() && entry.name.endsWith('.app') && !entry.name.startsWith('.')) {
          allAppPaths.push(path.join(appDir, entry.name))
        }
      }
    } catch {
      // Directory doesn't exist
    }
  }
  
  if (allAppPaths.length === 0) {
    logger.warn('uninstaller', 'No applications found')
    return []
  }
  
  logger.info('uninstaller', `Found ${allAppPaths.length} .app bundles, processing...`)
  
  // 2. Parallel batch reads
  const [bundleIds, versions, codesignResults, dirIndexes, launchIndex, allPkgIds] = await Promise.all([
    readBundleIds(allAppPaths),
    readAppVersions(allAppPaths),
    checkCodesignBatch(allAppPaths),
    buildDirIndexes(),
    buildLaunchIndexes(),
    getAllPkgIds(),
  ])
  
  // 3. Process each app with pre-built indexes (no more fs.readdir per app!)
  const apps: AppInstallInfo[] = []
  
  for (const appPath of allAppPaths) {
    const bundleId = bundleIds.get(appPath)
    if (!bundleId) continue
    if (isProtectedBundleId(bundleId)) continue
    
    try {
      const appStats = await fs.stat(appPath)
      const appSize = await getDirectorySize(appPath, 3)
      const version = versions.get(appPath) || 'Unknown'
      const codesignResult = codesignResults.get(appPath) || 'unknown'
      
      // Determine install source
      let installSource: AppInstallInfo['installSource'] = codesignResult
      if (installSource === 'unknown') {
        const masReceipt = path.join(appPath, 'Contents/_MASReceipt/receipt')
        if (fsSync.existsSync(masReceipt)) {
          installSource = 'app-store'
        } else if (allPkgIds.some(pkg => pkg.toLowerCase().includes(bundleId.toLowerCase()))) {
          installSource = 'pkg'
        } else {
          installSource = 'unsigned'
        }
      }
      
      // Fast associated files matching (no I/O!)
      const associatedFiles = matchAssociatedFiles(bundleId, path.basename(appPath), dirIndexes, launchIndex, allPkgIds)
      
      // Compute receipts (fast sync check)
      const receipts = findReceiptsFastSync(bundleId, allPkgIds)
      
      const totalSize = appSize + associatedFiles.reduce((sum, f) => sum + Math.max(0, f.sizeBytes), 0)
      
      apps.push({
        bundleId,
        name: path.basename(appPath),
        version,
        appPath,
        appSizeBytes: appSize,
        receiptPaths: receipts,
        associatedFiles,
        totalSizeBytes: totalSize,
        installSource,
        lastModified: appStats.mtimeMs,
      })
    } catch (err: any) {
      logger.warn('uninstaller', `Failed to get details for ${path.basename(appPath)}: ${err.message}`)
    }
  }
  
  apps.sort((a, b) => b.totalSizeBytes - a.totalSizeBytes)
  
  // Cache results
  scanCache.set(cacheKey, apps, CACHE_TTL.LONG)
  
  const elapsed = Date.now() - startTime
  logger.success('uninstaller', `Found ${apps.length} removable applications in ${elapsed}ms`)
  return apps
}

export async function createUninstallPlan(appInfo: AppInstallInfo, includeProtected = false): Promise<UninstallPlan> {
  // Compute sizes for items that need it
  const itemsWithSizes = await computeSizes([...appInfo.associatedFiles])
  
  const itemsToRemove = itemsWithSizes.filter(f => {
    if (isProtectedPath(f.path)) return false
    return !f.isProtected || includeProtected
  })
  const warnings: string[] = []
  let requiresAdmin = false
  
  for (const item of itemsToRemove) {
    if (item.type === 'launch-daemon' || item.type === 'launch-agent') {
      if (item.path.startsWith('/Library/') || item.path.startsWith('/System/Library/')) {
        requiresAdmin = true
        warnings.push(`Requires admin to remove ${item.type}: ${path.basename(item.path)}`)
      }
    }
    if (item.type === 'receipt' && item.path.startsWith('/Library/Receipts')) {
      requiresAdmin = true
    }
  }
  
  const protectedItems = itemsWithSizes.filter(f => f.isProtected && !includeProtected)
  if (protectedItems.length > 0) {
    warnings.push(`${protectedItems.length} protected system items excluded (enable "Include protected" to remove)`)
  }
  
  try {
    const { stdout } = await execFileAsync('pgrep', ['-f', appInfo.bundleId])
    if (stdout.trim()) {
      warnings.push(`Application appears to be running (PID: ${stdout.trim().split('\n')[0]}). Quit it first for clean uninstall.`)
    }
  } catch {
    // Not running
  }
  
  return {
    appInfo,
    itemsToRemove,
    totalFreedBytes: itemsToRemove.reduce((sum, item) => sum + item.sizeBytes, 0) + appInfo.appSizeBytes,
    warnings,
    requiresAdmin,
  }
}

async function removeLaunchItem(itemPath: string, requiresAdmin: boolean): Promise<boolean> {
  try {
    await execFileAsync('launchctl', ['unload', itemPath]).catch(() => {})
    
    if (requiresAdmin) {
      await execFileAsync('osascript', ['-e', adminRmScript(itemPath, false)])
    } else {
      await fs.unlink(itemPath)
    }
    return true
  } catch {
    return false
  }
}

export async function executeUninstall(plan: UninstallPlan, permanent = false): Promise<UninstallResult> {
  const { appInfo, itemsToRemove } = plan
  const result: UninstallResult = {
    freedBytes: 0,
    deletedPaths: [],
    failedPaths: [],
    appName: appInfo.name,
    bundleId: appInfo.bundleId,
  }
  
  logger.info('uninstaller', `Starting uninstall of ${appInfo.name} (${appInfo.bundleId})`, {
    itemsCount: itemsToRemove.length + 1,
    permanent,
  })
  
  for (const item of itemsToRemove) {
    try {
      const validatedPath = validateCleanPath(item.path)

      // Never trust the renderer-supplied plan: re-check protection here too.
      if (item.isProtected || isProtectedPath(validatedPath) || isProtectedBundleId(item.bundleId || '')) {
        result.failedPaths.push({ path: validatedPath, error: 'Защищённый системный элемент, удаление запрещено' })
        logger.warn('uninstaller', `Заблокировано удаление защищённого элемента: ${validatedPath}`)
        continue
      }

      if (await isPathWhitelisted(validatedPath)) {
        result.failedPaths.push({ path: validatedPath, error: 'Путь находится в белом списке' })
        logger.warn('uninstaller', `Пропущен защищённый путь из белого списка: ${validatedPath}`)
        continue
      }

      let success = false
      if (item.type === 'launch-agent' || item.type === 'launch-daemon') {
        success = await removeLaunchItem(validatedPath, plan.requiresAdmin)
      } else if (plan.requiresAdmin && (validatedPath.startsWith('/Library/') || validatedPath.startsWith('/System/Library/'))) {
        await execFileAsync('osascript', ['-e', adminRmScript(validatedPath, true)])
        success = true
      } else if (permanent) {
        await fs.rm(validatedPath, { recursive: true, force: true })
        success = true
      } else {
        const { shell } = await import('electron')
        await shell.trashItem(validatedPath)
        success = true
      }
      
      if (success) {
        result.freedBytes += item.sizeBytes
        result.deletedPaths.push(validatedPath)
        logger.info('uninstaller', `Removed: ${validatedPath} (${(item.sizeBytes / 1024 / 1024).toFixed(2)} MB)`)
      }
    } catch (err: any) {
      result.failedPaths.push({ path: item.path, error: err.message || 'Removal failed' })
      logger.error('uninstaller', `Failed to remove ${item.path}: ${err.message}`)
    }
  }
  
  // Remove app bundle
  try {
    const appPath = appInfo.appPath
    if (typeof appPath !== 'string' || !appPath.endsWith('.app')) {
      throw new Error('Некорректный путь приложения (ожидается .app бандл)')
    }
    if (appInfo.bundleId && isProtectedBundleId(appInfo.bundleId)) {
      throw new Error('Системное приложение Apple защищено от удаления')
    }
    const validatedAppPath = validateCleanPath(appPath)
    if (!validatedAppPath.endsWith('.app')) {
      throw new Error('Некорректный путь приложения (ожидается .app бандл)')
    }

    if (await isPathWhitelisted(validatedAppPath)) {
      throw new Error('Приложение находится в белом списке')
    }

    let success = false
    if (permanent) {
      await fs.rm(validatedAppPath, { recursive: true, force: true })
      success = true
    } else {
      const { shell } = await import('electron')
      await shell.trashItem(validatedAppPath)
      success = true
    }
    
    if (success) {
      result.freedBytes += appInfo.appSizeBytes
      result.deletedPaths.push(validatedAppPath)
      logger.info('uninstaller', `Removed app bundle: ${validatedAppPath} (${(appInfo.appSizeBytes / 1024 / 1024).toFixed(2)} MB)`)
    }
  } catch (err: any) {
    result.failedPaths.push({ path: appInfo.appPath, error: err.message || 'App bundle removal failed' })
    logger.error('uninstaller', `Failed to remove app bundle ${appInfo.appPath}: ${err.message}`)
  }
  
  if (result.deletedPaths.length > 0) {
    const { invalidateDiskCaches } = await import('./cache')
    invalidateDiskCaches()
    await recordCleanup({ source: 'uninstaller', freedBytes: result.freedBytes, itemCount: result.deletedPaths.length, permanent })
  }
  
  const { notificationService } = await import('./notifications')
  if (result.deletedPaths.length > 0) {
    notificationService.showCleanupComplete(result.freedBytes, result.deletedPaths.length)
  }
  
  logger.success('uninstaller', `Uninstall complete: ${appInfo.name}, freed ${(result.freedBytes / 1024 / 1024).toFixed(1)} MB, errors: ${result.failedPaths.length}`)
  
  return result
}

export async function executeBatchUninstall(plans: UninstallPlan[], permanent = false): Promise<UninstallResult[]> {
  const results: UninstallResult[] = []
  
  for (const plan of plans) {
    const result = await executeUninstall(plan, permanent)
    results.push(result)
    await new Promise(r => setTimeout(r, 200))
  }
  
  return results
}