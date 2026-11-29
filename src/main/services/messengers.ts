import * as path from 'path'
import * as os from 'os'
import * as fs from 'fs/promises'
import { MessengerCacheItem } from '../../types'
import { getDirectorySize } from './cleaner'
import { logger } from './logger'
import { CACHE_KEYS, CACHE_TTL, withCache } from './cache'

interface MessengerPathDef {
  type: string
  /** مسیر نسبی از Home — هر سگمنت می‌تواند شامل * باشد */
  relPath: string
  /** true = حذف کاملاً ایمن است؛ false = نیازمند احتیاط (ممکن است شامل رسانه‌های ذخیره‌شده باشد) */
  safe: boolean
}

interface MessengerDefinition {
  id: string
  name: string
  iconName: string
  paths: MessengerPathDef[]
}

const MESSENGER_DEFS: MessengerDefinition[] = [
  {
    id: 'telegram-appstore',
    name: 'Telegram (App Store)',
    iconName: 'Send',
    paths: [
      {
        type: 'Временные файлы и незавершенные загрузки (temp)',
        relPath: 'Library/Group Containers/6N38VWS5BX.ru.keepcoder.Telegram/appstore/temp',
        safe: true
      },
      {
        type: 'Кэш медиа и временных файлов учетной записи',
        relLibrary: 'Library/Group Containers/6N38VWS5BX.ru.keepcoder.Telegram/appstore/account-*/cached',
        relPath: 'Library/Group Containers/6N38VWS5BX.ru.keepcoder.Telegram/appstore/account-*/cached',
        safe: true
      } as any,
      {
        type: 'Кэш медиафайлов учетной записи — требует осторожности (полученные медиафайлы будут удалены)',
        relPath: 'Library/Group Containers/6N38VWS5BX.ru.keepcoder.Telegram/appstore/account-*/postbox/media',
        safe: false
      }
    ]
  },
  {
    id: 'telegram-desktop',
    name: 'Telegram Desktop',
    iconName: 'Send',
    paths: [
      {
        type: 'کش فایل‌های رسانه‌ای (user_data)',
        relPath: 'Library/Application Support/Telegram Desktop/tdata/user_data',
        safe: true
      }
    ]
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    iconName: 'MessageCircle',
    paths: [
      {
        type: 'Кэш HTTP настольного приложения',
        relPath: 'Library/Application Support/WhatsApp/Cache',
        safe: true
      },
      {
        type: 'Кэш кода настольного приложения',
        relPath: 'Library/Application Support/WhatsApp/Code Cache',
        safe: true
      },
      {
        type: 'Общие медиафайлы — требует осторожности (полученные медиафайлы будут удалены)',
        relPath: 'Library/Group Containers/group.net.whatsapp.WhatsApp.shared',
        safe: false
      }
    ]
  },
  {
    id: 'viber',
    name: 'Viber',
    iconName: 'Phone',
    paths: [
      {
        type: 'Полученные медиафайлы — требует осторожности (изображения и видео будут удалены)',
        relPath: 'Library/Application Support/ViberPC/*/Media',
        safe: false
      }
    ]
  },
  {
    id: 'discord',
    name: 'Discord',
    iconName: 'Gamepad2',
    paths: [
      { type: 'Веб-кэш', relPath: 'Library/Application Support/discord/Cache', safe: true },
      { type: 'Кэш кода', relPath: 'Library/Application Support/discord/Code Cache', safe: true },
      { type: 'Кэш GPU', relPath: 'Library/Application Support/discord/GPUCache', safe: true }
    ]
  },
  {
    id: 'slack',
    name: 'Slack',
    iconName: 'Hash',
    paths: [
      { type: 'Кэш приложения', relPath: 'Library/Application Support/Slack/Cache', safe: true },
      { type: 'Кэш Service Worker', relPath: 'Library/Application Support/Slack/Service Worker/CacheStorage', safe: true }
    ]
  },
  {
    id: 'imo',
    name: 'imo',
    iconName: 'Video',
    paths: [
      {
        type: 'Кэш приложения — требует осторожности',
        relPath: 'Library/Application Support/imo',
        safe: false
      }
    ]
  }
]

/** پشتیبانی از wildcard (*) در سگمنت‌های مسیر */
async function resolveGlob(base: string, segments: string[]): Promise<string[]> {
  if (segments.length === 0) return [base]
  const [head, ...rest] = segments
  let entries: string[]
  try {
    entries = await fs.readdir(base)
  } catch {
    return []
  }
  if (head.includes('*')) {
    const regex = new RegExp(
      '^' + head.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$'
    )
    const matched = entries.filter((e) => regex.test(e))
    const out: string[] = []
    for (const m of matched) {
      out.push(...(await resolveGlob(path.join(base, m), rest)))
    }
    return out
  }
  return resolveGlob(path.join(base, head), rest)
}

async function scanMessengerCachesInternal(): Promise<MessengerCacheItem[]> {
  logger.info('messengers', 'Сканирование кэшей мессенджеров (Telegram, WhatsApp, Viber, Discord, Slack, imo)...')
  const home = os.homedir()
  const results: MessengerCacheItem[] = []

  for (const m of MESSENGER_DEFS) {
    let totalSize = 0
    let detected = false
    const existingPaths: Array<{ type: string; path: string; sizeBytes: number; safe: boolean }> = []
    const seenPaths = new Set<string>()

    for (const p of m.paths) {
      const resolved = await resolveGlob(home, p.relPath.split('/'))
      for (const fullPath of resolved) {
        if (seenPaths.has(fullPath)) continue
        try {
          const stats = await fs.stat(fullPath)
          detected = true
          const size = stats.isDirectory() ? await getDirectorySize(fullPath, 5) : stats.size
          if (size > 0) {
            seenPaths.add(fullPath)
            totalSize += size
            existingPaths.push({
              type: p.type,
              path: fullPath,
              sizeBytes: size,
              safe: p.safe
            })
          }
        } catch {
          // مسیر وجود ندارد
        }
      }
    }

    if (detected && totalSize > 0) {
      existingPaths.sort((a, b) => b.sizeBytes - a.sizeBytes)
      results.push({
        id: m.id,
        messengerName: m.name,
        iconName: m.iconName,
        paths: existingPaths,
        totalSizeBytes: totalSize,
        detected: true
      })
    }
  }

  results.sort((a, b) => b.totalSizeBytes - a.totalSizeBytes)
  const totalSize = results.reduce((acc, i) => acc + i.totalSizeBytes, 0)
  logger.success('messengers', `Сканирование кэшей мессенджеров завершено: обнаружено ${results.length} мессенджеров, общий объём: ${(totalSize / (1024 * 1024)).toFixed(1)} МБ`)

  return results
}

// Exported function with caching (60s TTL)
export async function scanMessengerCaches(): Promise<MessengerCacheItem[]> {
  return withCache(CACHE_KEYS.MESSENGER_CACHES, scanMessengerCachesInternal, CACHE_TTL.LONG)
}
