import { describe, it, expect } from 'vitest'
import * as path from 'path'
import * as os from 'os'
import { validateStartupPath, isValidLaunchLabel } from '../startup'

const userAgents = path.join(os.homedir(), 'Library/LaunchAgents')

describe('validateStartupPath', () => {
  it('accepts a plist in ~/Library/LaunchAgents', () => {
    const p = path.join(userAgents, 'com.example.agent.plist')
    expect(validateStartupPath(p)).toBe(path.resolve(p))
  })

  it('accepts a .plist.disabled file', () => {
    const p = path.join(userAgents, 'com.example.agent.plist.disabled')
    expect(validateStartupPath(p)).toBe(path.resolve(p))
  })

  it('accepts system LaunchDaemons plists', () => {
    expect(validateStartupPath('/Library/LaunchDaemons/com.example.daemon.plist')).toBe(
      '/Library/LaunchDaemons/com.example.daemon.plist',
    )
  })

  it('rejects shell injection attempts in the path', () => {
    for (const evil of [
      '"; rm -rf ~; echo "',
      '$(touch pwned).plist',
      '`id`.plist',
      "a'; evil; '.plist",
    ]) {
      expect(() => validateStartupPath(path.join(userAgents, evil)), evil).toThrow()
    }
  })

  it('rejects paths outside Launch* directories (arbitrary rename guard)', () => {
    expect(() => validateStartupPath(path.join(os.homedir(), '.zshrc'))).toThrow()
    expect(() => validateStartupPath(path.join(os.homedir(), 'Library/Caches/com.example.plist'))).toThrow()
    expect(() => validateStartupPath('/etc/passwd.plist')).toThrow()
    expect(() => validateStartupPath(path.join(userAgents, 'nested/com.example.plist'))).toThrow()
  })

  it('rejects non-plist files and empty/non-string input', () => {
    expect(() => validateStartupPath(path.join(userAgents, 'foo.txt'))).toThrow()
    expect(() => validateStartupPath('')).toThrow()
    expect(() => validateStartupPath('   ')).toThrow()
    expect(() => validateStartupPath(undefined)).toThrow()
    expect(() => validateStartupPath(42)).toThrow()
  })

  it('collapses traversal before checking the directory', () => {
    const sneaky = path.join(userAgents, '..', '..', 'Caches', 'evil.plist')
    expect(() => validateStartupPath(sneaky)).toThrow()
  })
})

describe('isValidLaunchLabel', () => {
  it('accepts normal reverse-DNS labels', () => {
    expect(isValidLaunchLabel('com.example.agent')).toBe(true)
    expect(isValidLaunchLabel('com.google.Chrome')).toBe(true)
    expect(isValidLaunchLabel('agent-1')).toBe(true)
  })

  it('rejects labels with shell/launchctl metacharacters', () => {
    for (const bad of [
      'com.example.agent; rm -rf /',
      'foo bar',
      '$(id)',
      '`id`',
      'a"b',
      "a'b",
      'label/path',
      'label\\path',
      '',
      '-leading-dash',
      'a'.repeat(300),
    ]) {
      expect(isValidLaunchLabel(bad), bad).toBe(false)
    }
    expect(isValidLaunchLabel(undefined)).toBe(false)
    expect(isValidLaunchLabel(null)).toBe(false)
  })
})
