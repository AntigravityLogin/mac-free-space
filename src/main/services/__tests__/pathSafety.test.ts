import { describe, it, expect } from 'vitest'
import * as path from 'path'
import * as os from 'os'
import { validateCleanPath, isPathWhitelistedPath, appleScriptLiteral, adminRmScript } from '../pathSafety'

const home = os.homedir()

describe('validateCleanPath', () => {
  it('allows a child of ~/Library/Caches', () => {
    const target = path.join(home, 'Library/Caches/com.example.app')
    expect(validateCleanPath(target)).toBe(path.resolve(target))
  })

  it('allows an installed app bundle path', () => {
    expect(validateCleanPath('/Applications/Firefox.app')).toBe('/Applications/Firefox.app')
  })

  it('rejects the home directory itself', () => {
    expect(() => validateCleanPath(home)).toThrow(/protected root/)
  })

  it('rejects filesystem and library roots themselves', () => {
    for (const p of ['/', '/Library', '/Library/Caches', '/Applications', '/usr/local']) {
      expect(() => validateCleanPath(p), p).toThrow()
    }
  })

  it('rejects paths outside allowed roots', () => {
    expect(() => validateCleanPath('/etc/passwd')).toThrow(/not allowed/)
    expect(() => validateCleanPath('/System/Library/Fonts')).toThrow(/not allowed/)
  })

  it('rejects traversal that escapes the home directory', () => {
    const target = path.join(home, 'Library', '..', '..', '..', 'etc', 'passwd')
    expect(() => validateCleanPath(target)).toThrow()
  })

  it('rejects protected home folders themselves', () => {
    for (const p of ['Documents', 'Desktop', 'Downloads', 'Pictures']) {
      expect(() => validateCleanPath(path.join(home, p)), p).toThrow(/protected root/)
    }
  })

  it('rejects empty paths', () => {
    expect(() => validateCleanPath('')).toThrow()
    expect(() => validateCleanPath('   ')).toThrow()
  })
})

describe('isPathWhitelistedPath', () => {
  const whitelist = [path.join(home, 'Library/Caches/com.example.app')]

  it('matches the exact whitelisted path', () => {
    expect(isPathWhitelistedPath(path.join(home, 'Library/Caches/com.example.app'), whitelist)).toBe(true)
  })

  it('matches paths under a whitelisted directory', () => {
    expect(isPathWhitelistedPath(path.join(home, 'Library/Caches/com.example.app/Cache.db'), whitelist)).toBe(true)
  })

  it('does not match sibling paths with a common prefix', () => {
    expect(isPathWhitelistedPath(path.join(home, 'Library/Caches/com.example.app2'), whitelist)).toBe(false)
  })

  it('does not match unrelated paths or empty whitelist', () => {
    expect(isPathWhitelistedPath(path.join(home, 'Library/Caches/other'), whitelist)).toBe(false)
    expect(isPathWhitelistedPath(path.join(home, 'Library/Caches/com.example.app'), [])).toBe(false)
  })
})

describe('AppleScript quoting', () => {
  it('escapes quotes and backslashes in a literal', () => {
    expect(appleScriptLiteral('/tmp/a"b\\c')).toBe('"/tmp/a\\"b\\\\c"')
  })

  it('adminRmScript uses quoted form so $() cannot execute', () => {
    const script = adminRmScript('/tmp/$(touch pwned)')
    expect(script).toContain('quoted form of')
    expect(script).toContain('"/tmp/$(touch pwned)"')
    expect(script).not.toContain('rm -rf -- /tmp')
  })

  it('adminRmScript escapes embedded double quotes', () => {
    const script = adminRmScript('/tmp/a" b')
    expect(script).toContain('"/tmp/a\\" b"')
  })
})
