import { describe, it, expect } from 'vitest'
import * as path from 'path'
import * as os from 'os'
import { validateCleanPath, isSensitivePath } from '../pathSafety'
import { buildAdminScript } from '../dnsManager'
import { evaluateFullDiskAccess, TCC_DB_PATH } from '../permissions'
import { withCache, scanCache } from '../cache'
import { parallelMap } from '../uninstaller'
import { registerScan, cancelRegisteredScan, getScanController } from '../scanRegistry'

const home = os.homedir()

describe('validateCleanPath — credential subtrees', () => {
  it('denies ~/.ssh and anything below it', () => {
    expect(isSensitivePath(path.join(home, '.ssh'))).toBe(true)
    expect(isSensitivePath(path.join(home, '.ssh/id_rsa'))).toBe(true)
    expect(() => validateCleanPath(path.join(home, '.ssh/id_rsa'))).toThrow(/protected/)
  })

  it('denies ~/.gnupg, ~/.aws, gcloud config and ~/Library/Keychains', () => {
    for (const p of [
      '.gnupg/secring.gpg',
      '.aws/credentials',
      '.config/gcloud/access_tokens.db',
      'Library/Keychains/login.keychain-db',
    ]) {
      expect(() => validateCleanPath(path.join(home, p)), p).toThrow(/protected/)
    }
  })

  it('still allows ordinary cache paths', () => {
    const target = path.join(home, 'Library/Caches/com.example.app')
    expect(validateCleanPath(target)).toBe(path.resolve(target))
  })
})

describe('buildAdminScript (dnsManager)', () => {
  it('escapes quotes/backslashes in cmd and prompt', () => {
    const script = buildAdminScript('sysctl -w net.inet.ip.ttl=65', 'prompt "x" \\ y')
    expect(script).toContain('do shell script "sysctl -w net.inet.ip.ttl=65"')
    expect(script).toContain('"prompt \\"x\\" \\\\ y"')
    expect(script).toContain('with administrator privileges')
  })

  it('keeps $() inside the quoted literal', () => {
    const script = buildAdminScript('echo $(touch pwned)', 'p')
    expect(script).toContain('"echo $(touch pwned)"')
  })
})

describe('evaluateFullDiskAccess', () => {
  const probe = (p: string, accessible: boolean) => ({ path: p, accessible })

  it('TCC.db readable => FDA granted', () => {
    expect(evaluateFullDiskAccess([probe(TCC_DB_PATH, true)])).toBe(true)
  })

  it('single non-TCC readable path is not enough (no false positive)', () => {
    expect(
      evaluateFullDiskAccess([
        probe(path.join(home, 'Downloads'), true),
        probe(TCC_DB_PATH, false),
        probe(path.join(home, 'Documents'), false),
      ]),
    ).toBe(false)
  })

  it('two readable protected locations => FDA granted', () => {
    expect(
      evaluateFullDiskAccess([
        probe(path.join(home, 'Downloads'), true),
        probe(path.join(home, 'Documents'), true),
        probe(TCC_DB_PATH, false),
      ]),
    ).toBe(true)
  })

  it('nothing readable => no FDA', () => {
    expect(evaluateFullDiskAccess([probe(TCC_DB_PATH, false)])).toBe(false)
    expect(evaluateFullDiskAccess([])).toBe(false)
  })
})

describe('withCache in-flight deduplication', () => {
  it('runs the computation once for concurrent same-key callers', async () => {
    scanCache.clear()
    let calls = 0
    const fn = async () => {
      calls++
      await new Promise((r) => setTimeout(r, 20))
      return 42
    }
    const [a, b, c] = await Promise.all([
      withCache('test:dedup', fn),
      withCache('test:dedup', fn),
      withCache('test:dedup', fn),
    ])
    expect(calls).toBe(1)
    expect([a, b, c]).toEqual([42, 42, 42])

    // And after completion the cached value is served without recomputation.
    const d = await withCache('test:dedup', fn)
    expect(d).toBe(42)
    expect(calls).toBe(1)
  })

  it('does not cache failures: next call retries', async () => {
    scanCache.clear()
    let attempts = 0
    const flaky = async () => {
      attempts++
      if (attempts === 1) throw new Error('boom')
      return 'ok'
    }
    await expect(withCache('test:flaky', flaky)).rejects.toThrow('boom')
    await expect(withCache('test:flaky', flaky)).resolves.toBe('ok')
    expect(attempts).toBe(2)
  })
})

describe('parallelMap (uninstaller worker pool)', () => {
  it('preserves input order and respects the concurrency limit', async () => {
    let active = 0
    let maxActive = 0
    const items = Array.from({ length: 20 }, (_, i) => i)
    // Later items finish first (reverse delays) — order must still be preserved.
    const results = await parallelMap(
      items,
      async (n) => {
        active++
        maxActive = Math.max(maxActive, active)
        await new Promise((r) => setTimeout(r, 20 - n))
        active--
        return n * 2
      },
      4,
    )
    expect(results).toEqual(items.map((n) => n * 2))
    expect(maxActive).toBeLessThanOrEqual(4)
    expect(maxActive).toBeGreaterThan(1)
  })
})

describe('scanRegistry', () => {
  it('registers, looks up and cancels scans; abort cleans up', () => {
    const controller = new AbortController()
    registerScan('scan_test_1', controller)
    expect(getScanController('scan_test_1')).toBe(controller)
    expect(cancelRegisteredScan('scan_test_1')).toBe(true)
    expect(controller.signal.aborted).toBe(true)
    expect(getScanController('scan_test_1')).toBeUndefined()
    expect(cancelRegisteredScan('scan_test_1')).toBe(false)
    expect(cancelRegisteredScan('nope')).toBe(false)
  })
})
