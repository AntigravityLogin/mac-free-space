/**
 * Registry of in-flight directory scans, keyed by scanId.
 * Replaces the former `(global as any).__registerScan` hack: scanner and IPC
 * now share one typed module. A scanId is broadcast to the renderer with every
 * progress event, so the renderer can call `scan:cancel` with that id.
 */
const activeScans = new Map<string, AbortController>()

export function registerScan(scanId: string, controller: AbortController): void {
  activeScans.set(scanId, controller)
  controller.signal.addEventListener(
    'abort',
    () => {
      activeScans.delete(scanId)
    },
    { once: true },
  )
}

export function getScanController(scanId: string): AbortController | undefined {
  return activeScans.get(scanId)
}

export function cancelRegisteredScan(scanId: string): boolean {
  const controller = activeScans.get(scanId)
  if (!controller) return false
  controller.abort()
  activeScans.delete(scanId)
  return true
}

export function activeScanCount(): number {
  return activeScans.size
}
