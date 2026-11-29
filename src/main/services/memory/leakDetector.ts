import { ProcessMemoryInfo } from '../../../types'

/**
 * Memory leak detection utilities
 */

/**
 * Analyze processes for potential memory leaks
 */
export function detectMemoryLeaks(processes: ProcessMemoryInfo[]): {
  warnings: ProcessMemoryInfo[]
  critical: ProcessMemoryInfo[]
  summary: {
    totalLeakCandidates: number
    criticalLeakCandidates: number
    totalMemoryAtRisk: number
  }
} {
  const warnings: ProcessMemoryInfo[] = []
  const critical: ProcessMemoryInfo[] = []

  for (const proc of processes) {
    const effBytes = proc.totalGroupRssBytes || proc.rssBytes

    // Critical: > 1.2 GB or > 12% system RAM
    if (effBytes > 1.2 * 1024 * 1024 * 1024 || proc.memPercentage >= 12) {
      critical.push(proc)
    }
    // Warning: dev processes > 700MB, helpers > 800MB, or grouped > 800MB with many children
    else if (
      (proc.category === 'dev' && effBytes > 700 * 1024 * 1024) ||
      (proc.command.includes('Helper') && effBytes > 800 * 1024 * 1024) ||
      (proc.childProcessCount && proc.childProcessCount > 10 && effBytes > 800 * 1024 * 1024)
    ) {
      warnings.push(proc)
    }
  }

  const totalMemoryAtRisk = [...critical, ...warnings].reduce(
    (sum, p) => sum + (p.totalGroupRssBytes || p.rssBytes),
    0
  )

  return {
    warnings,
    critical,
    summary: {
      totalLeakCandidates: warnings.length + critical.length,
      criticalLeakCandidates: critical.length,
      totalMemoryAtRisk,
    }
  }
}

/**
 * Get process groups sorted by memory usage
 */
export function getTopMemoryConsumers(processes: ProcessMemoryInfo[], limit = 10): ProcessMemoryInfo[] {
  return [...processes]
    .sort((a, b) => (b.totalGroupRssBytes || b.rssBytes) - (a.totalGroupRssBytes || a.rssBytes))
    .slice(0, limit)
}

/**
 * Calculate memory statistics by category
 */
export function getMemoryByCategory(processes: ProcessMemoryInfo[]): Record<string, {
  count: number
  totalRss: number
  totalVsz: number
  avgCpu: number
}> {
  const stats: Record<string, { count: number; totalRss: number; totalVsz: number; cpuSum: number; cpuCount: number }> = {}

  for (const proc of processes) {
    const cat = proc.category
    if (!stats[cat]) {
      stats[cat] = { count: 0, totalRss: 0, totalVsz: 0, cpuSum: 0, cpuCount: 0 }
    }
    stats[cat].count++
    stats[cat].totalRss += proc.totalGroupRssBytes || proc.rssBytes
    stats[cat].totalVsz += proc.totalGroupRssBytes ? proc.totalGroupRssBytes : proc.vszBytes
    stats[cat].cpuSum += proc.cpuPercentage
    stats[cat].cpuCount++
  }

  const result: Record<string, { count: number; totalRss: number; totalVsz: number; avgCpu: number }> = {}
  for (const [cat, data] of Object.entries(stats)) {
    result[cat] = {
      count: data.count,
      totalRss: data.totalRss,
      totalVsz: data.totalVsz,
      avgCpu: data.cpuCount > 0 ? data.cpuSum / data.cpuCount : 0,
    }
  }

  return result
}