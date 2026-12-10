import * as fs from 'fs/promises'
import { spawn, execFile } from 'child_process'
import { promisify } from 'util'
import { DiskInfo, APFSVolumeInfo } from '../../types'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

/**
 * Run `cmd1 args1 | cmd2 args2` without a shell: spawn both processes and
 * pipe stdout→stdin. Only ever called with static, hardcoded commands.
 */
function runPipedCommand(cmd1: string, args1: string[], cmd2: string, args2: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p1 = spawn(cmd1, args1)
    const p2 = spawn(cmd2, args2)
    let out = ''
    p2.stdout.on('data', (d) => { out += d })
    p2.stderr.on('data', () => {})
    p1.stdout.pipe(p2.stdin)
    p1.on('error', reject)
    p2.on('error', reject)
    p2.on('close', (code) => {
      if (code === 0) resolve(out)
      else reject(new Error(`${cmd2} exited with code ${code}`))
    })
  })
}

async function runPlutilJson(args: string[]): Promise<string> {
  return runPipedCommand(args[0], args.slice(1), 'plutil', ['-convert', 'json', '-o', '-', '-'])
}

const execFileAsync = promisify(execFile)

async function runSimpleCommand(cmd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync(cmd, args)
  return stdout
}

async function getDiskUsageInternal(): Promise<DiskInfo> {
  // 1. Try native APFS discovery via diskutil & plutil
  try {
    const infoJson = await runPlutilJson(['diskutil', 'info', '-plist', '/'])
    const rootInfo = JSON.parse(infoJson)

    if (rootInfo.FilesystemType?.toLowerCase() === 'apfs' || rootInfo.FilesystemName?.toLowerCase() === 'apfs') {
      const containerRef = rootInfo.APFSContainerReference || rootInfo.ParentWholeDisk

      const apfsJson = await runPlutilJson(['diskutil', 'apfs', 'list', '-plist'])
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

    const stdout = await runSimpleCommand('df', ['-k', '/'])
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

