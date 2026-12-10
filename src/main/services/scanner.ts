import * as fs from 'fs/promises'
import * as path from 'path'
import { execFile } from 'child_process'
import { BrowserWindow } from 'electron'

const execFileAsync = (file: string, args: string[], options: { timeout?: number }) =>
  new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      if (error) {
        reject(Object.assign(error, { stdout, stderr }))
      } else {
        resolve({ stdout: stdout as string, stderr: stderr as string })
      }
    })
  })

/**
 * Configuration options for directory scanning
 */
export interface ScanOptions {
  /** Maximum depth to traverse (default: 20) */
  maxDepth?: number
  /** Follow symbolic links (default: false) */
  followSymlinks?: boolean
  /** Include hidden files/directories starting with . (default: false) */
  includeHidden?: boolean
  /** Progress callback: called periodically with current path and bytes scanned */
  onProgress?: (currentPath: string, bytesScanned: number, itemsScanned: number) => void
  /** AbortSignal for cancellation support */
  signal?: AbortSignal
  /** Throttle progress updates (ms, default: 500) */
  progressThrottleMs?: number
  /** Minimum file size to include in results (bytes, default: 0) */
  minSize?: number
  /** Custom filter function for entries */
  filter?: (entry: { name: string; path: string; isDirectory: boolean; size: number }) => boolean
}

/**
 * Result of a directory size calculation
 */
export interface DirectorySizeResult {
  /** Total size in bytes */
  sizeBytes: number
  /** Number of files encountered */
  fileCount: number
  /** Number of directories encountered */
  dirCount: number
  /** Whether the scan completed fully (not cancelled) */
  completed: boolean
  /** Error message if scan failed partially */
  error?: string
}

/**
 * File entry with metadata
 */
export interface FileEntry {
  name: string
  path: string
  size: number
  isDirectory: boolean
  isSymlink: boolean
  modifiedTime: number
  depth: number
}

/**
 * Large file entry for findLargeFiles
 */
export interface LargeFileEntry {
  path: string
  name: string
  size: number
  extension: string
  lastModified: number
  isDirectory: boolean
}

/**
 * Duplicate file group
 */
export interface DuplicateGroup {
  hash: string
  size: number
  files: Array<{
    path: string
    name: string
    lastModified: number
    selectedForDeletion?: boolean
  }>
}

/**
 * Progress information for long-running scans
 */
export interface ScanProgress {
  currentPath: string
  bytesScanned: number
  itemsScanned: number
  depth: number
  isComplete: boolean
}

/**
 * Main DirectoryScanner class - unified scanning logic for the entire app
 */
export class DirectoryScanner {
  private static instance: DirectoryScanner | null = null

  private constructor() {}

  static getInstance(): DirectoryScanner {
    if (!DirectoryScanner.instance) {
      DirectoryScanner.instance = new DirectoryScanner()
    }
    return DirectoryScanner.instance
  }

  /**
   * Calculate total size of a directory (non-recursive for files, recursive for dirs)
   * Uses fast `du` command when available, falls back to Node.js traversal
   */
  async getDirectorySize(dirPath: string, options: ScanOptions = {}): Promise<DirectorySizeResult> {
    const {
      maxDepth = 20,
      followSymlinks = false,
      includeHidden = false,
      onProgress,
      signal,
      progressThrottleMs = 500,
      filter,
    } = options

    // Generate scan ID for progress tracking
    const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    let lastProgressTime = 0
    let bytesScanned = 0
    let itemsScanned = 0
    let error: string | undefined

    // Create AbortController if not provided
    const controller = new AbortController()
    const combinedSignal = signal
      ? AbortSignal.any([signal, controller.signal])
      : controller.signal

    // Register scan for cancellation support
    try {
      const registerScan = (global as any).__registerScan
      if (registerScan) {
        registerScan(scanId, controller)
      }
    } catch {
      // Ignore if not available
    }

    // Wrapped progress callback that also broadcasts
    const broadcastProgress = (currentPath: string, bytes: number, items: number) => {
      if (onProgress) {
        onProgress(currentPath, bytes, items)
      }
      const now = Date.now()
      if (now - lastProgressTime >= progressThrottleMs) {
        broadcastScanProgress(scanId, {
          currentPath,
          bytesScanned: bytes,
          itemsScanned: items,
          depth: 0,
          isComplete: false,
        })
        lastProgressTime = now
      }
    }

    try {
      // Try fast du command first for top-level directories
      if (maxDepth >= 1) {
        try {
          const duResult = await this.runDu(dirPath)
          if (duResult.sizeBytes > 0) {
            broadcastScanProgress(scanId, {
              currentPath: dirPath,
              bytesScanned: duResult.sizeBytes,
              itemsScanned: 1,
              depth: 0,
              isComplete: true,
            })
            return {
              sizeBytes: duResult.sizeBytes,
              fileCount: 0,
              dirCount: 0,
              completed: true,
            }
          }
        } catch {
          // Fall through to manual traversal
        }
      }

      // Manual traversal with progress and cancellation support
      const result = await this.traverseDirectory(dirPath, {
        maxDepth,
        followSymlinks,
        includeHidden,
        signal: combinedSignal,
        onEntry: (entry) => {
          if (filter && !filter(entry)) return

          bytesScanned += entry.size
          itemsScanned++
          broadcastProgress(entry.path, bytesScanned, itemsScanned)
        },
      })

      broadcastScanProgress(scanId, {
        currentPath: dirPath,
        bytesScanned: result.totalSize,
        itemsScanned,
        depth: 0,
        isComplete: true,
      })

      return {
        sizeBytes: result.totalSize,
        fileCount: result.fileCount,
        dirCount: result.dirCount,
        completed: !combinedSignal.aborted,
        error,
      }
    } catch (err: any) {
      if (combinedSignal.aborted || err.name === 'AbortError') {
        broadcastScanProgress(scanId, {
          currentPath: dirPath,
          bytesScanned,
          itemsScanned,
          depth: 0,
          isComplete: true,
        })
        return {
          sizeBytes: bytesScanned,
          fileCount: itemsScanned,
          dirCount: 0,
          completed: false,
          error: 'Scan cancelled by user',
        }
      }
      error = err.message
      return {
        sizeBytes: bytesScanned,
        fileCount: itemsScanned,
        dirCount: 0,
        completed: false,
        error,
      }
    }
  }

  /**
   * Traverse directory with full control (async iterator for memory efficiency)
   */
  async *traverse(
    rootPath: string,
    options: ScanOptions = {}
  ): AsyncIterable<FileEntry> {
    const {
      maxDepth = 20,
      followSymlinks = false,
      includeHidden = false,
      signal,
      filter,
    } = options

    const queue: Array<{ dir: string; depth: number }> = [{ dir: rootPath, depth: 0 }]
    let head = 0

    while (head < queue.length) {
      if (signal?.aborted) {
        throw new DOMException('Scan cancelled', 'AbortError')
      }

      const current = queue[head++]
      if (current.depth > maxDepth) continue

      let entries: Array<{ name: string; isDirectory: boolean; isSymlink: boolean; path: string }>

      try {
        const rawEntries = await fs.readdir(current.dir, { withFileTypes: true })
        entries = rawEntries
          .filter((e) => includeHidden || !e.name.startsWith('.'))
          .map((e) => ({
            name: e.name,
            isDirectory: e.isDirectory(),
            isSymlink: e.isSymbolicLink(),
            path: path.join(current.dir, e.name),
          }))
      } catch {
        continue // Skip unreadable directories
      }

      for (const entry of entries) {
        if (signal?.aborted) {
          throw new DOMException('Scan cancelled', 'AbortError')
        }

        let size = 0
        let modifiedTime = Date.now()

        try {
          const stats = await fs.lstat(entry.path)
          size = stats.size
          modifiedTime = stats.mtimeMs
        } catch {
          // Ignore stat errors
        }

        const fileEntry: FileEntry = {
          name: entry.name,
          path: entry.path,
          size,
          isDirectory: entry.isDirectory,
          isSymlink: entry.isSymlink,
          modifiedTime,
          depth: current.depth,
        }

        if (filter && !filter(fileEntry)) continue

        yield fileEntry

        if (entry.isDirectory && !entry.isSymlink && current.depth < maxDepth) {
          if (followSymlinks || !entry.isSymlink) {
            queue.push({ dir: entry.path, depth: current.depth + 1 })
          }
        }

        // Yield control to event loop periodically
        if (queue.length % 100 === 0) {
          await new Promise((r) => setImmediate(r))
        }
      }
    }
  }

  /**
   * Find large files in a directory tree
   */
  async findLargeFiles(
    rootPath: string,
    minSizeBytes: number,
    options: ScanOptions = {}
  ): Promise<LargeFileEntry[]> {
    const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const controller = new AbortController()
    const combinedSignal = options.signal
      ? AbortSignal.any([options.signal, controller.signal])
      : controller.signal

    // Register scan for cancellation support
    try {
      const registerScan = (global as any).__registerScan
      if (registerScan) {
        registerScan(scanId, controller)
      }
    } catch {}

    const results: LargeFileEntry[] = []
    let itemsScanned = 0
    let lastProgressTime = 0
    const progressThrottleMs = options.progressThrottleMs ?? 500

    try {
      for await (const entry of this.traverse(rootPath, {
        ...options,
        signal: combinedSignal,
        minSize: minSizeBytes,
        filter: (e) => !e.isDirectory && e.size >= minSizeBytes,
      })) {
        const ext = path.extname(entry.name).toLowerCase() || '(no extension)'
        results.push({
          path: entry.path,
          name: entry.name,
          size: entry.size,
          extension: ext,
          lastModified: entry.modifiedTime,
          isDirectory: entry.isDirectory,
        })

        itemsScanned++
        const now = Date.now()
        if (now - lastProgressTime >= progressThrottleMs) {
          broadcastScanProgress(scanId, {
            currentPath: entry.path,
            bytesScanned: entry.size,
            itemsScanned,
            depth: entry.depth,
            isComplete: false,
          })
          lastProgressTime = now
        }

        // Yield to event loop
        if (itemsScanned % 50 === 0) {
          await new Promise((r) => setImmediate(r))
        }
      }

      broadcastScanProgress(scanId, {
        currentPath: rootPath,
        bytesScanned: results.reduce((sum, r) => sum + r.size, 0),
        itemsScanned,
        depth: 0,
        isComplete: true,
      })

      // Sort by size descending
      results.sort((a, b) => b.size - a.size)
      return results
    } catch (err: any) {
      if (combinedSignal.aborted || err.name === 'AbortError') {
        broadcastScanProgress(scanId, {
          currentPath: rootPath,
          bytesScanned: 0,
          itemsScanned,
          depth: 0,
          isComplete: true,
        })
        return []
      }
      throw err
    }
  }

  /**
   * Find duplicate files using 3-level algorithm: size → prefix hash → full hash
   */
  async findDuplicates(
    rootPath: string,
    minSizeBytes: number,
    options: ScanOptions = {}
  ): Promise<DuplicateGroup[]> {
    const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const controller = new AbortController()
    const combinedSignal = options.signal
      ? AbortSignal.any([options.signal, controller.signal])
      : controller.signal

    // Register scan for cancellation support
    try {
      const registerScan = (global as any).__registerScan
      if (registerScan) {
        registerScan(scanId, controller)
      }
    } catch {}

    const crypto = await import('crypto')

    // Level 1: Group by size
    const sizeGroups = new Map<number, string[]>()
    let itemsScanned = 0
    let lastProgressTime = 0
    const progressThrottleMs = options.progressThrottleMs ?? 500

    // Helper to broadcast progress
    const broadcast = (currentPath: string, bytes: number, items: number, depth: number, isComplete: boolean) => {
      broadcastScanProgress(scanId, { currentPath, bytesScanned: bytes, itemsScanned: items, depth, isComplete })
    }

    try {
      for await (const entry of this.traverse(rootPath, {
        ...options,
        signal: combinedSignal,
        minSize: minSizeBytes,
        filter: (e) => !e.isDirectory && e.size >= minSizeBytes,
      })) {
        if (!sizeGroups.has(entry.size)) {
          sizeGroups.set(entry.size, [])
        }
        sizeGroups.get(entry.size)!.push(entry.path)

        itemsScanned++
        const now = Date.now()
        if (now - lastProgressTime >= progressThrottleMs) {
          broadcast(entry.path, entry.size, itemsScanned, entry.depth, false)
          lastProgressTime = now
        }

        if (itemsScanned % 50 === 0) {
          await new Promise((r) => setImmediate(r))
        }
      }

      // Level 2: For groups with >1 file, compute prefix hash (first 8KB)
      const prefixHashGroups = new Map<string, string[]>()

      for (const [size, files] of sizeGroups) {
        if (files.length < 2) continue

        for (const filePath of files) {
          if (combinedSignal.aborted) break
          try {
            const handle = await fs.open(filePath, 'r')
            const buffer = Buffer.alloc(8192)
            const { bytesRead } = await handle.read(buffer, 0, 8192, 0)
            await handle.close()

            if (bytesRead > 0) {
              const hash = crypto.createHash('md5').update(buffer.subarray(0, bytesRead)).digest('hex')
              const key = `${size}:${hash}`
              if (!prefixHashGroups.has(key)) {
                prefixHashGroups.set(key, [])
              }
              prefixHashGroups.get(key)!.push(filePath)
            }
          } catch {
            // Skip unreadable files
          }
        }
      }

      // Level 3: For prefix hash groups with >1 file, compute full SHA-256
      const duplicateGroups: DuplicateGroup[] = []

      for (const [key, files] of prefixHashGroups) {
        if (files.length < 2) continue

        const fullHashGroups = new Map<string, string[]>()

        for (const filePath of files) {
          if (combinedSignal.aborted) break
          try {
            const hash = await this.computeFileHash(filePath, 'sha256')
            if (!fullHashGroups.has(hash)) {
              fullHashGroups.set(hash, [])
            }
            fullHashGroups.get(hash)!.push(filePath)
          } catch {
            // Skip
          }
        }

        for (const [hash, dupFiles] of fullHashGroups) {
          if (dupFiles.length >= 2) {
            const size = parseInt(key.split(':')[0], 10)
            duplicateGroups.push({
              hash,
              size,
              files: dupFiles.map((f) => ({
                path: f,
                name: path.basename(f),
                lastModified: 0,
              })),
            })
          }
        }
      }

      broadcast(rootPath, 0, duplicateGroups.length, 0, true)

      // Sort by total wasted space (size * (count - 1))
      duplicateGroups.sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1))
      return duplicateGroups
    } catch (err: any) {
      if (combinedSignal.aborted || err.name === 'AbortError') {
        broadcast(rootPath, 0, 0, 0, true)
        return []
      }
      throw err
    }
  }

  /**
   * Scan a directory and return immediate children with sizes (for Data Analyzer drill-down)
   */
  async scanDirectoryChildren(
    dirPath: string,
    options: ScanOptions = {}
  ): Promise<Array<{
    name: string
    path: string
    size: number
    isDirectory: boolean
    isSymlink: boolean
    itemCount: number
    modifiedTime: number
  }>> {
    const entries = await this.getDirectoryEntries(dirPath, options)
    const results: Array<{
      name: string
      path: string
      size: number
      isDirectory: boolean
      isSymlink: boolean
      itemCount: number
      modifiedTime: number
    }> = []
    // Bounded concurrency: `du` per child without a limit forks hundreds
    // of processes when scanning e.g. /System/Volumes/Data.
    const CONCURRENCY = 8
    for (let i = 0; i < entries.length; i += CONCURRENCY) {
      const chunk = entries.slice(i, i + CONCURRENCY)
      const chunkResults = await Promise.all(
        chunk.map(async (entry) => {
        let size = 0
        let itemCount = 0

        if (entry.isDirectory) {
          const sizeResult = await this.getDirectorySize(entry.path, { maxDepth: 2, signal: options.signal })
          size = sizeResult.sizeBytes
          itemCount = sizeResult.fileCount + sizeResult.dirCount
        } else {
          size = entry.size
          itemCount = 1
        }

        return {
          name: entry.name,
          path: entry.path,
          size,
          isDirectory: entry.isDirectory,
          isSymlink: entry.isSymlink,
          itemCount,
          modifiedTime: entry.modifiedTime,
        }
        }),
      )
      results.push(...chunkResults)
    }

    // Sort by size descending
    results.sort((a, b) => b.size - a.size)
    return results
  }

  /**
   * Get directory entries (non-recursive)
   */
  private async getDirectoryEntries(
    dirPath: string,
    options: ScanOptions = {}
  ): Promise<FileEntry[]> {
    const { includeHidden = false, signal } = options

    if (signal?.aborted) {
      throw new DOMException('Scan cancelled', 'AbortError')
    }

    try {
      const rawEntries = await fs.readdir(dirPath, { withFileTypes: true })
      return rawEntries
        .filter((e) => includeHidden || !e.name.startsWith('.'))
        .map((e) => ({
          name: e.name,
          path: path.join(dirPath, e.name),
          size: 0,
          isDirectory: e.isDirectory(),
          isSymlink: e.isSymbolicLink(),
          modifiedTime: Date.now(),
          depth: 0,
        }))
    } catch {
      return []
    }
  }

  /**
   * Internal traversal for size calculation
   */
  private async traverseDirectory(
    dirPath: string,
    options: {
      maxDepth: number
      followSymlinks: boolean
      includeHidden: boolean
      signal?: AbortSignal
      onEntry?: (entry: { name: string; path: string; isDirectory: boolean; size: number }) => void
    }
  ): Promise<{ totalSize: number; fileCount: number; dirCount: number }> {
    let totalSize = 0
    let fileCount = 0
    let dirCount = 0

    const queue: Array<{ dir: string; depth: number }> = [{ dir: dirPath, depth: 0 }]
    let head = 0

    while (head < queue.length) {
      if (options.signal?.aborted) {
        throw new DOMException('Scan cancelled', 'AbortError')
      }

      const current = queue[head++]
      if (current.depth > options.maxDepth) continue

      let entries: Array<{ name: string; isDirectory: boolean; isSymlink: boolean; path: string }>

      try {
        const rawEntries = await fs.readdir(current.dir, { withFileTypes: true })
        entries = rawEntries
          .filter((e) => options.includeHidden || !e.name.startsWith('.'))
          .map((e) => ({
            name: e.name,
            isDirectory: e.isDirectory(),
            isSymlink: e.isSymbolicLink(),
            path: path.join(current.dir, e.name),
          }))
      } catch {
        continue
      }

      for (const entry of entries) {
        if (options.signal?.aborted) {
          throw new DOMException('Scan cancelled', 'AbortError')
        }

        let size = 0
        try {
          const stats = await fs.lstat(entry.path)
          size = stats.size
        } catch {
          // Ignore
        }

        if (entry.isDirectory) {
          dirCount++
          if (options.onEntry) {
            options.onEntry({ name: entry.name, path: entry.path, isDirectory: true, size })
          }
          if (!entry.isSymlink && current.depth < options.maxDepth) {
            if (options.followSymlinks || !entry.isSymlink) {
              queue.push({ dir: entry.path, depth: current.depth + 1 })
            }
          }
        } else {
          fileCount++
          totalSize += size
          if (options.onEntry) {
            options.onEntry({ name: entry.name, path: entry.path, isDirectory: false, size })
          }
        }
      }

      // Yield to event loop
      if (queue.length % 100 === 0) {
        await new Promise((r) => setImmediate(r))
      }
    }

    return { totalSize, fileCount, dirCount }
  }

  /**
   * Run `du -sk -x` for fast directory size estimation
   */
  private async runDu(targetPath: string): Promise<{ sizeBytes: number; success: boolean }> {
    try {
      // execFile (no shell): paths with $, `, ", spaces are passed literally.
      // du exits non-zero on permission errors but still prints partial totals,
      // so stdout is parsed even when the command "fails".
      const { stdout } = await execFileAsync('du', ['-sk', '-x', targetPath], { timeout: 30000 }).catch((e: any) => ({
        stdout: (e && e.stdout) || '',
        stderr: '',
      }))
      const m = (stdout || '').trim().match(/^(\d+)/)
      if (m) {
        return { sizeBytes: parseInt(m[1], 10) * 1024, success: true }
      }
      return { sizeBytes: 0, success: false }
    } catch {
      return { sizeBytes: 0, success: false }
    }
  }

  /**
   * Compute file hash (SHA-256 by default)
   */
  private async computeFileHash(filePath: string, algorithm: 'md5' | 'sha256' = 'sha256'): Promise<string> {
    const crypto = await import('crypto')
    const handle = await fs.open(filePath, 'r')
    const hash = crypto.createHash(algorithm)
    const buffer = Buffer.alloc(64 * 1024) // 64KB chunks

    try {
      while (true) {
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
        if (bytesRead === 0) break
        hash.update(buffer.subarray(0, bytesRead))
      }
    } finally {
      await handle.close()
    }

    return hash.digest('hex')
  }
}

/**
 * Broadcast scan progress to all renderer windows
 */
function broadcastScanProgress(scanId: string, progress: ScanProgress): void {
  try {
    const windows = BrowserWindow.getAllWindows()
    for (const win of windows) {
      if (!win.isDestroyed()) {
        win.webContents.send('scan:progress', { scanId, ...progress })
      }
    }
  } catch {
    // Ignore if windows not ready
  }
}

/**
 * Export singleton instance for convenience
 */
export const directoryScanner = DirectoryScanner.getInstance()