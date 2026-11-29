import * as os from 'os'
import * as path from 'path'

/**
 * Centralized application configuration
 * All magic numbers, timeouts, paths, and thresholds should be defined here
 */
export const config = {
  /** Application metadata */
  app: {
    name: 'MacFreeSpace',
    version: '0.10.9',
    bundleId: 'com.kirill.macfreespace',
  },

  /** Scanner configuration */
  scan: {
    /** Default timeout for scan operations (ms) */
    defaultTimeout: 30000,
    /** Extended timeout for /Users directory (ms) */
    usersTimeout: 40000,
    /** Batch size for parallel processing */
    batchSize: 8,
    /** Maximum traversal depth */
    maxDepth: 20,
    /** Progress update throttle (ms) */
    progressThrottleMs: 500,
    /** Minimum cache size to display (bytes) */
    minCacheSize: 500 * 1024,
    /** Large file threshold presets (bytes) */
    largeFileThresholds: {
      small: 50 * 1024 * 1024,      // 50 MB
      medium: 100 * 1024 * 1024,    // 100 MB
      large: 500 * 1024 * 1024,     // 500 MB
      huge: 1024 * 1024 * 1024,     // 1 GB
    },
    /** Duplicate detection minimum size (bytes) */
    duplicateMinSize: 512 * 1024,   // 512 KB
  },

  /** Cleaner configuration */
  cleaner: {
    /** Allowed root directories for cleanup operations */
    allowedRoots: [
      os.homedir(),
      '/Library/Caches',
      '/Library/Logs',
      '/private/var/log',
      '/Applications',
      '/System/Volumes/Data/Applications',
      '/opt/homebrew',
      '/usr/local',
    ] as const,
    /** Minimum cache size to include in results (bytes) */
    minCacheSize: 500 * 1024,
    /** AI model cache paths to detect */
    aiModelPaths: [
      'Library/Application Support/Google/Chrome/OptGuideOnDeviceModel',
      'Library/Application Support/Google/Chrome Beta/OptGuideOnDeviceModel',
      'Library/Application Support/Google/Chrome Canary/OptGuideOnDeviceModel',
      'Library/Application Support/Google/Chrome Dev/OptGuideOnDeviceModel',
      'Library/Application Support/BraveSoftware/Brave-Browser/OptGuideOnDeviceModel',
      'Library/Application Support/Microsoft Edge/OptGuideOnDeviceModel',
      'Library/Application Support/Arc/User Data/OptGuideOnDeviceModel',
      'Library/Application Support/Yandex/YandexBrowser/OptGuideOnDeviceModel',
    ] as const,
  },

  /** Cache configuration */
  cache: {
    /** TTL presets (milliseconds) */
    ttl: {
      short: 10_000,       // 10s - real-time metrics
      medium: 30_000,      // 30s - default for scans
      long: 60_000,        // 1m - heavy scans
      veryLong: 300_000,   // 5m - rarely changing data
    },
    /** Maximum log entries in ring buffer */
    maxLogEntries: 5000,
  },

  /** UI configuration */
  ui: {
    /** Window dimensions */
    window: {
      defaultWidth: 1100,
      defaultHeight: 760,
      minWidth: 920,
      minHeight: 620,
    },
    /** Sidebar width */
    sidebarWidth: 256,
    /** Tray update interval (ms) */
    trayUpdateInterval: 30_000,
    /** Auto-refresh interval for metrics (ms) */
    metricsRefreshInterval: 3_000,
  },

  /** Memory management thresholds */
  memory: {
    /** Leak warning threshold for processes (bytes) */
    leakWarningBytes: 800 * 1024 * 1024,
    /** Heavy leak warning threshold (bytes) */
    heavyLeakWarningBytes: 1.2 * 1024 * 1024 * 1024,
    /** Memory pressure thresholds */
    pressure: {
      warningRamPercent: 70,
      criticalRamPercent: 85,
      warningSwapPercent: 50,
      criticalSwapPercent: 80,
    },
    /** Protected system processes that cannot be killed */
    protectedProcesses: [
      'launchd',
      'kernel_task',
      'WindowServer',
      'logd',
      'fseventsd',
      'diskarbitrationd',
      'opendirectoryd',
      'securityd',
      'loginwindow',
    ] as const,
  },

  /** Disk/APFS paths */
  disk: {
    /** Data volume root */
    dataVolumeRoot: '/System/Volumes/Data',
    /** Common system paths to map to Data volume */
    dataVolumeAliases: [
      '/Users',
      '/Applications',
      '/Library',
      '/private',
      '/opt',
    ] as const,
  },

  /** DNS configuration */
  dns: {
    /** Default DNS profiles available */
    defaultProfiles: [
      'cloudflare',
      'adguard',
      'google',
      'cloudflare-security',
      'quad9',
      'opendns',
      'yandex',
    ] as const,
    /** AI DNS profiles for Gemini/Antigravity access */
    aiDnsProfiles: [
      'ai-dns-ai',
      'ai-cloudflare',
      'ai-google',
      'ai-quad9',
      'ai-adguard',
      'ai-custom-111',
      'ai-comss-one',
    ] as const,
    /** TTL profiles for DPI bypass */
    ttlProfiles: [
      'ttl-default',
      'ttl-65',
      'ttl-128',
    ] as const,
  },

  /** Developer tools cache targets */
  devTools: {
    targets: [
      { id: 'xcode-derived-data', name: 'Xcode DerivedData', paths: ['Library/Developer/Xcode/DerivedData'], depth: 15 },
      { id: 'xcode-archives', name: 'Xcode Archives & Caches', paths: ['Library/Developer/Xcode/Archives', 'Library/Caches/com.apple.dt.Xcode'], depth: 15 },
      { id: 'xcode-simulators', name: 'iOS Simulators Caches', paths: ['Library/Developer/CoreSimulator/Caches'], depth: 15 },
      { id: 'cocoapods-cache', name: 'CocoaPods Cache', paths: ['Library/Caches/CocoaPods'], depth: 15 },
      { id: 'android-caches', name: 'Android Studio / AVD', paths: ['.android/build-cache', '.android/avd', 'Library/Android/sdk/system-images'], depth: 15 },
      { id: 'docker-cache', name: 'Docker Desktop Caches', paths: ['Library/Containers/com.docker.docker/Data/vms', '.docker/buildx/refs'], depth: 15 },
      { id: 'npm-cache', name: 'Node.js (NPM Cache)', paths: ['.npm/_cacache', '.npm'], depth: 15 },
      { id: 'yarn-cache', name: 'Yarn Cache', paths: ['Library/Caches/Yarn', '.yarn/cache'], depth: 15 },
      { id: 'pnpm-cache', name: 'PNPM Store & Cache', paths: ['Library/pnpm/store', 'Library/Caches/pnpm', '.pnpm-store'], depth: 15 },
      { id: 'bun-cache', name: 'Bun Cache', paths: ['.bun/install/cache'], depth: 15 },
      { id: 'pip-cache', name: 'Python (Pip Cache)', paths: ['Library/Caches/pip', '.cache/pip'], depth: 15 },
      { id: 'homebrew-cache', name: 'Homebrew Cache', paths: ['Library/Caches/Homebrew'], depth: 15 },
      { id: 'gradle-cache', name: 'Gradle Cache', paths: ['.gradle/caches'], depth: 15 },
      { id: 'cargo-cache', name: 'Rust (Cargo Cache)', paths: ['.cargo/registry/cache'], depth: 15 },
      { id: 'go-cache', name: 'Go (Build & Module Cache)', paths: ['Library/Caches/go-build', 'go/pkg'], depth: 15 },
      { id: 'unity-unreal-cache', name: 'Unity & Unreal Caches', paths: ['Library/Caches/com.unity3d.UnityEditor', 'Library/Application Support/Epic/UnrealEngine/Common/DerivedDataCache'], depth: 15 },
    ] as const,
  },

  /** Browser cache definitions */
  browsers: {
    definitions: [
      {
        id: 'safari',
        name: 'Apple Safari',
        iconName: 'Compass',
        paths: [
          { type: 'Кэш веб-страниц и графики (Safari & WebKit Cache)', relPath: 'Library/Caches/com.apple.Safari' },
          { type: 'Песочный кэш браузера (Sandboxed Cache)', relPath: 'Library/Containers/com.apple.Safari/Data/Library/Caches/com.apple.Safari' },
          { type: 'Кэш иконок сайтов (Favicons)', relPath: 'Library/Safari/Favicon Cache' },
          { type: 'Кэш иконок для стартовой страницы (Touch Icons)', relPath: 'Library/Safari/Touch Icons Cache' },
          { type: 'Временный кэш движка WebKit', relPath: 'Library/Containers/com.apple.Safari/Data/Library/Caches/com.apple.Safari/WebKitCache' },
          { type: 'Состояние зависших сессий и крашей (Saved State)', relPath: 'Library/Saved Application State/com.apple.Safari.savedState' },
          { type: 'Логи и данные сбоев (Diagnostic Reports)', relPath: 'Library/Logs/DiagnosticReports' },
        ],
      },
      // ... other browser definitions
    ] as const,
  },

  /** System paths for various operations */
  paths: {
    /** Common system directories */
    system: {
      caches: '/Library/Caches',
      logs: '/Library/Logs',
      varLog: '/private/var/log',
      applications: '/Applications',
      dataVolumeRoot: '/System/Volumes/Data',
      users: '/Users',
      private: '/private',
      opt: '/opt',
    },
    /** User directories */
    user: {
      caches: path.join(os.homedir(), 'Library', 'Caches'),
      logs: path.join(os.homedir(), 'Library', 'Logs'),
      trash: path.join(os.homedir(), '.Trash'),
      downloads: path.join(os.homedir(), 'Downloads'),
      documents: path.join(os.homedir(), 'Documents'),
      desktop: path.join(os.homedir(), 'Desktop'),
      pictures: path.join(os.homedir(), 'Pictures'),
      movies: path.join(os.homedir(), 'Movies'),
      music: path.join(os.homedir(), 'Music'),
      mail: path.join(os.homedir(), 'Library', 'Mail'),
      mobileSync: path.join(os.homedir(), 'Library', 'Application Support', 'MobileSync', 'Backup'),
      containers: path.join(os.homedir(), 'Library', 'Containers'),
      groupContainers: path.join(os.homedir(), 'Library', 'Group Containers'),
      applicationSupport: path.join(os.homedir(), 'Library', 'Application Support'),
      preferences: path.join(os.homedir(), 'Library', 'Preferences'),
      savedState: path.join(os.homedir(), 'Library', 'Saved Application State'),
    },
  },
} as const

/** Type for the configuration */
export type Config = typeof config

/** Convenience accessors */
export const getConfig = () => config
export const getScanConfig = () => config.scan
export const getCleanerConfig = () => config.cleaner
export const getCacheConfig = () => config.cache
export const getUIConfig = () => config.ui
export const getMemoryConfig = () => config.memory
export const getDiskConfig = () => config.disk
export const getDnsConfig = () => config.dns
export const getDevToolsConfig = () => config.devTools
export const getPathsConfig = () => config.paths