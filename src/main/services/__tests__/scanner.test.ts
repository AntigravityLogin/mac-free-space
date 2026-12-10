import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fs from 'fs/promises'
import * as os from 'os'
import * as path from 'path'
import { directoryScanner } from '../scanner'

let tmpDir: string

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mfs-scan-test-'))
})

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true })
})

describe('DirectoryScanner.getDirectorySize', () => {
  it('measures a directory with files', async () => {
    await fs.writeFile(path.join(tmpDir, 'a.bin'), Buffer.alloc(8192))
    await fs.mkdir(path.join(tmpDir, 'sub'))
    await fs.writeFile(path.join(tmpDir, 'sub', 'b.bin'), Buffer.alloc(4096))

    const result = await directoryScanner.getDirectorySize(tmpDir)
    expect(result.completed).toBe(true)
    // du reports in 1K blocks; at least the raw content must be accounted for
    expect(result.sizeBytes).toBeGreaterThanOrEqual(8192 + 4096)
  })

  it('returns 0 for an empty directory', async () => {
    const result = await directoryScanner.getDirectorySize(tmpDir)
    expect(result.sizeBytes).toBe(0)
  })
})

describe('DirectoryScanner.findDuplicates', () => {
  it('groups identical files and ignores unique ones', async () => {
    const payload = Buffer.alloc(16384, 7)
    await fs.writeFile(path.join(tmpDir, 'one.bin'), payload)
    await fs.writeFile(path.join(tmpDir, 'two.bin'), payload)
    await fs.writeFile(path.join(tmpDir, 'unique.bin'), Buffer.alloc(16384, 9))

    const groups = await directoryScanner.findDuplicates(tmpDir, 1024)
    expect(groups).toHaveLength(1)
    expect(groups[0].files).toHaveLength(2)
    expect(groups[0].size).toBe(16384)
  })

  it('finds no duplicates when all files differ', async () => {
    await fs.writeFile(path.join(tmpDir, 'a.bin'), Buffer.alloc(4096, 1))
    await fs.writeFile(path.join(tmpDir, 'b.bin'), Buffer.alloc(4096, 2))

    const groups = await directoryScanner.findDuplicates(tmpDir, 1024)
    expect(groups).toHaveLength(0)
  })
})
