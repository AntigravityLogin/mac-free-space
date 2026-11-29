import * as fs from 'fs/promises'
import { DiskInfo, APFSVolumeInfo } from '../../types'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

async function runShellCommand(command: string): Promise<string> {
  // For commands with pipes, use execFile with shell but validated command
  const { exec } = await import('child_process')
  const { promisify } = await import('util')
  const execAsync = promisify(exec)
  const { stdout } = await execAsync(command)
  return stdout
}

async function getDiskUsageInternal(): Promise<DiskInfo> {
  // 1. Try native APFS discovery via diskutil & plutil
  try {
    const infoJson = await runShellCommand('diskutil info -plist / | plutil -convert json -o - -')
    const rootInfo = JSON.parse(infoJson)

    if (rootInfo.FilesystemType?.toLowerCase() === 'apfs' || rootInfo.FilesystemName?.toLowerCase() === 'apfs') {
      const containerRef = rootInfo.APFSContainerReference || rootInfo.ParentWholeDisk

      const apfsJson = await runShellCommand('diskutil apfs list -plist | plutil -convert json -o - -')
      const apfsData = JSON.parse(apfsJson)

      const containers: any[] = apfsData.Containers || []
      // Find the specific container holding root / boot volume
      const targetContainer = containers.find((c: any) =>
        c.ContainerReference === containerRef ||
        c.APFSContainerUUID === rootInfo.APFSContainerUUID ||
        (c.Volumes && c.Volumes.some((v: any) => v.DeviceIdentifier === rootInfo.DeviceIdentifier || v.DeviceIdentifier === rootInfo.ParentWholeDisk))
      ) || containers[0]

      if (targetContainer && targetContainer.Volumes) {
        let systemBytes = 0
        let dataBytes = 0
        let vmBytes = 0
        let prebootBytes = 0
        let recoveryBytes = 0
        let updateBytes = 0
        let checksumTotalUsed = 0

        const apfsVolumes: APFSVolumeInfo[] = []

        for (const v of targetContainer.Volumes) {
          const capInUse = Number(v.CapacityInUse) || 0
          const roles: string[] = Array.isArray(v.Roles) ? v.Roles : (v.Role ? [v.Role] : [])
          const primaryRole = roles[0] || 'Unknown'

          checksumTotalUsed += capInUse

          if (roles.includes('System')) {
            systemBytes += capInUse
          } else if (roles.includes('Data')) {
            dataBytes += capInUse
          } else if (roles.includes('VM')) {
            vmBytes += capInUse
          } else if (roles.includes('Preboot')) {
            prebootBytes += capInUse
          } else if (roles.includes('Recovery')) {
            recoveryBytes += capInUse
          } else if (roles.includes('Update')) {
            updateBytes += capInUse
          }

          apfsVolumes.push({
            name: v.Name || 'APFS Volume',
            role: primaryRole,
            roles,
            capacityInUse: capInUse,
            deviceIdentifier: v.DeviceIdentifier || '',
            fileVault: Boolean(v.FileVault),
            sealed: Boolean(v.Sealed),
            mountPoint: v.MountPoint,
            uuid: v.APFSVolumeUUID
          })
        }

        const totalBytes = Number(targetContainer.CapacityCeiling) || (checksumTotalUsed + Number(targetContainer.CapacityFree || 0))
        const freeBytes = Number(targetContainer.CapacityFree) || Math.max(0, totalBytes - checksumTotalUsed)
        const usedBytes = checksumTotalUsed > 0 ? checksumTotalUsed : Math.max(0, totalBytes - freeBytes)
        const usedPercentage = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0

        const diskResult: DiskInfo = {
          mount: '/',
          filesystem: rootInfo.VolumeName ? `${rootInfo.VolumeName} (APFS)` : 'Macintosh HD (APFS)',
          totalBytes,
          usedBytes,
          freeBytes,
          usedPercentage,
          isAPFS: true,
          systemBytes,
          dataBytes,
          vmBytes,
          prebootBytes,
          recoveryBytes,
          updateBytes,
          containerReference: targetContainer.ContainerReference,
          checksumTotalUsed,
          apfsVolumes
        }

        logger.info('disk', `Метрики APFS получены: ${(freeBytes / (1024 * 1024 * 1024)).toFixed(1)} GB свободно из ${(totalBytes / (1024 * 1024 * 1024)).toFixed(1)} GB (${usedPercentage}% занято)`, {
          container: targetContainer.ContainerReference,
          volumesCount: apfsVolumes.length,
          dataBytes,
          systemBytes
        })

        return diskResult
      }
    }
  } catch (apfsError: any) {
    logger.warn('disk', `Ошибка нативного APFS запроса: ${apfsError.message}, переключение на statfs/df`)
  }

  // 2. Fallback: statfs & df for non-APFS / older macOS / error
  try {
    const stats = await fs.statfs('/')
    const totalBytes = stats.bsize * stats.blocks
    const freeBytes = stats.bsize * stats.bfree
    const availableBytes = stats.bsize * stats.bavail
    const usedBytes = totalBytes - freeBytes

    const stdout = await runShellCommand('df -k /')
    const lines = stdout.trim().split('\n')
    let filesystem = 'Macintosh HD'

    if (lines.length > 1) {
      const parts = lines[1].split(/\s+/)
      filesystem = parts[0]
    }

    const usedPercentage = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0

    logger.info('disk', `Метрики диска получены (df/statfs): ${(freeBytes / (1024 * 1024 * 1024)).toFixed(1)} GB свободно (${usedPercentage}% занято)`)

    return {
      mount: '/',
      filesystem,
      totalBytes,
      usedBytes,
      freeBytes: availableBytes,
      usedPercentage,
      isAPFS: false,
      systemBytes: 0,
      dataBytes: usedBytes,
      vmBytes: 0,
      prebootBytes: 0,
      recoveryBytes: 0,
      updateBytes: 0
    }
  } catch (error: any) {
    logger.error('disk', `Критическая ошибка получения данных диска: ${error.message}`)
    return {
      mount: '/',
      filesystem: 'Macintosh HD',
      totalBytes: 0,
      usedBytes: 0,
      freeBytes: 0,
      usedPercentage: 0,
      isAPFS: false
    }
  }
}

// Exported function with caching (30s TTL)
export async function getDiskUsage(): Promise<DiskInfo> {
  return withCache(CACHE_KEYS.DISK_USAGE, getDiskUsageInternal, CACHE_TTL.MEDIUM)
}

