import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'

/** Allowed roots for any deletion operation. */
export const ALLOWED_CLEAN_ROOTS = [
  os.homedir(),
  '/Library/Caches',
  '/Library/Logs',
  '/Library/LaunchAgents',
  '/Library/LaunchDaemons',
  '/private/var/log',
  '/Applications',
  '/System/Volumes/Data/Applications',
  '/System/Volumes/Data/Library',
  '/opt/homebrew',
  '/usr/local',
] as const

/**
 * Credential / keychain subtrees that must never be deletion targets,
 * even though they live under the (broad) home-directory allowed root.
 * Prefix-based: the path itself and anything below it are denied.
 */
function denyPrefixPaths(): string[] {
  const home = os.homedir()
  const sensitive = [
    path.join(home, '.ssh'),
    path.join(home, '.gnupg'),
    path.join(home, '.aws'),
    path.join(home, '.config/gcloud'),
    path.join(home, 'Library/Keychains'),
  ]
  return sensitive.map((p) => path.resolve(p))
}

export function isSensitivePath(targetPath: string): boolean {
  const target = path.resolve(targetPath)
  return denyPrefixPaths().some((root) => target === root || target.startsWith(root + path.sep))
}

function denyExactPaths(): Set<string> {
  const home = os.homedir()
  const exact = [
    '/',
    home,
    '/System',
    '/usr',
    '/Library',
    '/private',
    '/var',
    '/opt',
    '/usr/local',
    '/opt/homebrew',
    '/Applications',
    '/System/Volumes/Data/Applications',
    '/Library/Caches',
    '/Library/Logs',
    '/Library/LaunchAgents',
    '/Library/LaunchDaemons',
    '/private/var/log',
    path.join(home, 'Library'),
    path.join(home, 'Documents'),
    path.join(home, 'Desktop'),
    path.join(home, 'Pictures'),
    path.join(home, 'Downloads'),
    path.join(home, 'Movies'),
    path.join(home, 'Music'),
    path.join(home, '.Trash'),
  ]
  return new Set(exact.map((p) => path.resolve(p)))
}

function isUnderRoot(target: string, rootRaw: string): boolean {
  const root = path.resolve(rootRaw)
  return target === root || target.startsWith(root + path.sep)
}

/**
 * Validate that a path is inside an allowed root and is not itself a
 * protected root (home dir, /Applications, ~/Documents, ...).
 * Symlink escapes are rejected via realpath when the target exists.
 */
export function validateCleanPath(targetPath: string): string {
  if (typeof targetPath !== 'string' || targetPath.trim() === '') {
    throw new Error('Empty cleanup path')
  }
  const normalized = path.resolve(targetPath)
  const deny = denyExactPaths()

  if (deny.has(normalized)) {
    throw new Error(`Path is a protected root and cannot be deleted directly: ${targetPath}`)
  }

  if (isSensitivePath(normalized)) {
    throw new Error(`Path is in a protected credential subtree and cannot be deleted: ${targetPath}`)
  }

  const allowed = ALLOWED_CLEAN_ROOTS.some((root) => isUnderRoot(normalized, root))
  if (!allowed) {
    throw new Error(
      `Cleanup path not allowed: ${targetPath}. Allowed roots: ${ALLOWED_CLEAN_ROOTS.join(', ')}`,
    )
  }

  // Symlink-escape check: the real location must also be allowed & not denied.
  try {
    const real = fs.realpathSync(normalized)
    if (deny.has(real) || isSensitivePath(real)) {
      throw new Error(`Path resolves to a protected root: ${targetPath}`)
    }
    const realAllowed = ALLOWED_CLEAN_ROOTS.some((root) => isUnderRoot(real, root))
    if (!realAllowed) {
      throw new Error(`Path resolves outside allowed roots (symlink escape): ${targetPath} -> ${real}`)
    }
  } catch (err: any) {
    if (err && typeof err.message === 'string' && (err.message.includes('protected root') || err.message.includes('symlink escape'))) {
      throw err
    }
    // Path does not exist yet / not accessible: prefix check above is enough,
    // the subsequent stat() in callers will fail with a proper error.
  }

  return normalized
}

/** Pure whitelist match: target equals a whitelist entry or lives under it. */
export function isPathWhitelistedPath(targetPath: string, whitelist: string[]): boolean {
  if (!whitelist || whitelist.length === 0) return false
  const target = path.resolve(targetPath)
  return whitelist.some((entry) => {
    if (!entry) return false
    const root = path.resolve(entry)
    return target === root || target.startsWith(root + path.sep)
  })
}

/** Escape a value as an AppleScript string literal: "..." */
export function appleScriptLiteral(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
  return `"${escaped}"`
}

/**
 * Build an admin `osascript` command that runs `rm -rf -- <path>` where the
 * path is passed through AppleScript `quoted form of`, which produces
 * shell-safe quoting. Safe for paths containing $, `, ", spaces, etc.
 */
export function adminRmScript(targetPath: string, recursive = true): string {
  const flag = recursive ? '-rf' : '-f'
  return `do shell script ("rm ${flag} -- " & quoted form of ${appleScriptLiteral(targetPath)}) with administrator privileges`
}
