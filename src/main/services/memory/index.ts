/**
 * Memory Management Module
 *
 * Split into focused sub-modules:
 * - memoryInfo: Detailed memory information (vm_stat, swap, pressure)
 * - processManager: Process listing, categorization, grouping
 * - memoryActions: Purge, restart Finder/Dock/QuickLook, kill processes
 * - leakDetector: Leak detection, top consumers, category stats
 */

export { getDetailedMemoryInfo } from './memoryInfo'
export { getProcessesMemory } from './processManager'
export { killProcess, killProcessGroup, executeMemoryAction } from './memoryActions'
export { detectMemoryLeaks, getTopMemoryConsumers, getMemoryByCategory } from './leakDetector'

// Re-export types
export type { MemoryDetailedInfo, ProcessMemoryInfo, MemoryActionResult, MemoryQuickAction } from '../../../types'