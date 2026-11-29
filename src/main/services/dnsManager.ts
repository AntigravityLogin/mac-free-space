import { execFile } from 'child_process'
import { promisify } from 'util'
import { DnsProfile, DnsStatus, TtlProfile, TtlStatus } from '../../types'
import { logger } from './logger'

const execFileAsync = promisify(execFile)

// Helper for commands that need shell (pipes, etc.) - only for trusted static commands
async function runShellCommand(command: string): Promise<string> {
  const { exec } = await import('child_process')
  const { promisify } = await import('util')
  const execAsync = promisify(exec)
  const { stdout } = await execAsync(command)
  return stdout
}

// Helper to extract stdout from execFileAsync result
function getStdout(result: { stdout: string; stderr: string }): string {
  return result.stdout
}

export const DNS_PROFILES: DnsProfile[] = [
  {
    id: 'cloudflare',
    name: 'Cloudflare 1.1.1.1',
    provider: 'Cloudflare',
    description: 'Самый быстрый в мире публичный DNS с максимальной защитой конфиденциальности.',
    primaryIpv4: '1.1.1.1',
    secondaryIpv4: '1.0.0.1',
    tags: ['Скорость', 'Приватность', 'Популярный'],
    recommended: true
  },
  {
    id: 'adguard',
    name: 'AdGuard DNS',
    provider: 'AdGuard',
    description: 'Блокирует рекламу, баннеры, трекеры и счетчики аналитики на уровне всей системы.',
    primaryIpv4: '94.140.14.14',
    secondaryIpv4: '94.140.15.15',
    tags: ['Блокировка рекламы', 'Анти-трекинг'],
    recommended: true
  },
  {
    id: 'google',
    name: 'Google Public DNS',
    provider: 'Google',
    description: 'Глобальная распределенная сеть Anycast DNS с максимальным аптаймом.',
    primaryIpv4: '8.8.8.8',
    secondaryIpv4: '8.8.4.4',
    tags: ['Стабильность', 'Глобальный']
  },
  {
    id: 'cloudflare-security',
    name: 'Cloudflare Security',
    provider: 'Cloudflare 1.1.1.2',
    description: 'Автоматическая фильтрация фишинга, вирусов и известных вредоносных сайтов.',
    primaryIpv4: '1.1.1.2',
    secondaryIpv4: '1.0.0.2',
    tags: ['Безопасность', 'Анти-фишинг']
  },
  {
    id: 'quad9',
    name: 'Quad9 Security',
    provider: 'Quad9 Foundation',
    description: 'Швейцарский некоммерческий DNS с блокировкой киберугроз на базе 18+ фидов безопасности.',
    primaryIpv4: '9.9.9.9',
    secondaryIpv4: '149.112.112.112',
    tags: ['Безопасность', 'Приватность']
  },
  {
    id: 'opendns',
    name: 'Cisco OpenDNS',
    provider: 'Cisco',
    description: 'Проверенный временем DNS-сервис с интеллектуальной маршрутизацией.',
    primaryIpv4: '208.67.222.222',
    secondaryIpv4: '208.67.220.220',
    tags: ['Надежность', 'Cisco']
  },
  {
    id: 'yandex',
    name: 'Яндекс DNS',
    provider: 'Yandex',
    description: 'Быстрые серверы с низкой задержкой (ping) в России и странах СНГ.',
    primaryIpv4: '77.88.8.8',
    secondaryIpv4: '77.88.8.1',
    tags: ['Низкий Ping', 'СНГ']
  }
]

// TTL-профили (обход DPI-блокировок в macOS): sysctl net.inet.ip.ttl / net.inet6.ip6.hlim
export const TTL_PROFILES: TtlProfile[] = [
  {
    id: 'ttl-default',
    name: 'По умолчанию (64)',
    value: 64,
    description: 'Стандартное значение TTL macOS/Unix. Обычный маршрут без обхода блокировок.',
    tags: ['Стандарт']
  },
  {
    id: 'ttl-65',
    name: 'Обход DPI (TTL 65)',
    value: 65,
    description: 'Штатный обход блокировок: пакеты с TTL 65 не отсекаются на 65-м транзитном узле при подмене маршрута.',
    tags: ['Обход DPI', 'Популярный'],
    recommended: true
  },
  {
    id: 'ttl-128',
    name: 'Windows-подобный (TTL 128)',
    value: 128,
    description: 'Имитация значения TTL систем Windows — для сетей с фильтрацией по сигнатурам ОС.',
    tags: ['Обход DPI']
  }
]

// DNS-серверы, через которые стабильно работают ИИ-сервисы (Gemini, Google AI, Antigravity) из России
export const AI_DNS_PROFILES: DnsProfile[] = [
  {
    id: 'ai-dns-ai',
    name: 'DNS-AI.ru',
    provider: 'DNS-AI',
    description: 'Специализированный DNS для доступа к ИИ и сервисам с поддержкой DoH (https://dns.dns-ai.ru/dns-query).',
    primaryIpv4: '194.87.196.13',
    secondaryIpv4: '194.87.196.13',
    dohUrl: 'https://dns.dns-ai.ru/dns-query',
    tags: ['ИИ', 'DoH', 'DNS-AI', 'Популярный'],
    recommended: true
  },
  {
    id: 'ai-cloudflare',
    name: 'Cloudflare AI (1.1.1.1)',
    provider: 'Cloudflare',
    description: 'Основной DNS для Gemini/Antigravity: не подменяет ответы, мгновенный резолвинг эндпоинтов Google AI.',
    primaryIpv4: '1.1.1.1',
    secondaryIpv4: '1.0.0.1',
    tags: ['ИИ', 'Gemini', 'Antigravity', 'Скорость'],
    recommended: true
  },
  {
    id: 'ai-google',
    name: 'Google AI DNS (8.8.8.8)',
    provider: 'Google',
    description: 'Родной DNS Google: прямой доступ к generativelanguage.googleapis.com и эндпоинтам Gemini без перехвата.',
    primaryIpv4: '8.8.8.8',
    secondaryIpv4: '8.8.4.4',
    tags: ['ИИ', 'Gemini', 'Google']
  },
  {
    id: 'ai-quad9',
    name: 'Quad9 AI (9.9.9.9)',
    provider: 'Quad9',
    description: 'Защищённый DNS без блокировок нейросетевых доменов: доступен Antigravity и Google AI из РФ.',
    primaryIpv4: '9.9.9.9',
    secondaryIpv4: '149.112.112.112',
    tags: ['ИИ', 'Antigravity', 'Безопасность']
  },
  {
    id: 'ai-adguard',
    name: 'AdGuard AI (94.140.14.14)',
    provider: 'AdGuard',
    description: 'Гибрид: блокировка рекламы + полноценный доступ к api Gemini и облачным ИИ-сервисам Google.',
    primaryIpv4: '94.140.14.14',
    secondaryIpv4: '94.140.15.15',
    tags: ['ИИ', 'Gemini', 'Анти-трекинг']
  },
  {
    id: 'ai-custom-111',
    name: 'Пользовательский AI (111.88.96.54)',
    provider: 'Custom',
    description: 'Пользовательский DNS-сервер для доступа к ИИ-сервисам (Gemini / Antigravity) из России.',
    primaryIpv4: '111.88.96.54',
    secondaryIpv4: '111.88.96.55',
    tags: ['ИИ', 'Gemini', 'Antigravity', 'Пользовательский']
  },
  {
    id: 'ai-comss-one',
    name: 'Comss.one DNS',
    provider: 'Comss.one',
    description: 'Быстрый DNS для обхода ограничений и стабильного доступа к заблокированным сервисам и ИИ (dns.comss.one).',
    primaryIpv4: '83.220.169.155',
    secondaryIpv4: '212.109.195.93',
    tags: ['ИИ', 'Comss', 'Обход ограничений', 'Популярный'],
    recommended: true
  }
]

async function getActiveNetworkInterface(): Promise<string> {
  try {
    const result = await execFileAsync('networksetup', ['-listallnetworkservices'])
    const stdout = getStdout(result)
    const services = stdout
      .split('\n')
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 0 && !s.startsWith('An asterisk') && !s.startsWith('*'))

    // Prefer Wi-Fi or Ethernet
    if (services.includes('Wi-Fi')) return 'Wi-Fi'
    if (services.includes('Ethernet')) return 'Ethernet'
    return services[0] || 'Wi-Fi'
  } catch {
    return 'Wi-Fi'
  }
}

export async function getCurrentDnsStatus(): Promise<DnsStatus> {
  const iface = await getActiveNetworkInterface()
  try {
    const result = await execFileAsync('networksetup', ['-getdnsservers', iface])
    const raw = getStdout(result).trim()

    if (raw.includes("aren't any DNS Servers") || raw.length === 0) {
      return {
        activeInterface: iface,
        currentServers: [],
        isCustom: false
      }
    }

    const servers = raw.split('\n').map((s: string) => s.trim()).filter(Boolean)
    let matchedProfileId: string | undefined

    // Проверяем как основной каталог DNS, так и AI-DNS каталог (Gemini/Antigravity)
    for (const p of [...DNS_PROFILES, ...AI_DNS_PROFILES]) {
      if (servers.includes(p.primaryIpv4)) {
        matchedProfileId = p.id
        break
      }
    }

    return {
      activeInterface: iface,
      currentServers: servers,
      isCustom: servers.length > 0,
      matchedProfileId
    }
  } catch (err: any) {
    logger.warn('dns', `Не удалось получить статус DNS: ${err.message}`)
    return {
      activeInterface: iface,
      currentServers: [],
      isCustom: false
    }
  }
}

export async function applyDnsProfile(profileId: string | null): Promise<{ success: boolean; message: string }> {
  const iface = await getActiveNetworkInterface()
  logger.info('dns', `Запрос изменения DNS профиля на интерфейсе ${iface}: ${profileId || 'dhcp'}`)

  try {
    if (!profileId || profileId === 'dhcp') {
      // Clear custom DNS -> set to Empty (DHCP / Router default)
      await execFileAsync('networksetup', ['-setdnsservers', iface, 'Empty'])
      await runShellCommand('dscacheutil -flushcache || true')
      const msg = `DNS сброшен на значения по умолчанию (DHCP) для ${iface}.`
      logger.success('dns', msg)
      return { success: true, message: msg }
    }

    // Ищем профиль в основном каталоге и в AI-DNS каталоге (Gemini/Antigravity)
    const profile = [...DNS_PROFILES, ...AI_DNS_PROFILES].find(p => p.id === profileId)
    if (!profile) {
      logger.error('dns', `Профиль DNS "${profileId}" не найден в каталоге`)
      return { success: false, message: 'Профиль DNS не найден.' }
    }

    const servers = [profile.primaryIpv4, profile.secondaryIpv4].filter((s): s is string => Boolean(s))
    await execFileAsync('networksetup', ['-setdnsservers', iface, ...servers])
    await runShellCommand('dscacheutil -flushcache || true')

    const msg = `Установлен DNS "${profile.name}" (${profile.primaryIpv4}) на ${iface}!`
    logger.success('dns', msg, { profile: profile.name, servers: [profile.primaryIpv4, profile.secondaryIpv4] })

    return {
      success: true,
      message: msg
    }
  } catch (err: any) {
    logger.error('dns', `Ошибка установки DNS: ${err.message}`)
    return {
      success: false,
      message: err.message || 'Ошибка установки DNS-серверов.'
    }
  }
}

// Запрос прав администратора macOS через osascript — sysctl -w требует root.
async function runWithAdmin(cmd: string, prompt: string): Promise<string> {
  const script = `do shell script "${cmd}" with prompt "${prompt}" with administrator privileges`
  // Use execFileAsync with osascript to avoid shell injection
  const { stdout } = await execFileAsync('osascript', ['-e', script])
  return stdout
}

export async function getCurrentTtl(): Promise<TtlStatus> {
  try {
    const [v4, v6] = await Promise.all([
      execFileAsync('sysctl', ['-n', 'net.inet.ip.ttl']),
      execFileAsync('sysctl', ['-n', 'net.inet6.ip6.hlim'])
    ])
    const ttl = parseInt(getStdout(v4).trim(), 10)
    const hopLimit = parseInt(getStdout(v6).trim(), 10)

    let matchedProfileId: string | undefined
    for (const p of TTL_PROFILES) {
      if (p.value === ttl) {
        matchedProfileId = p.id
        break
      }
    }

    return {
      ttl,
      hopLimit,
      matchedProfileId,
      isCustom: matchedProfileId !== undefined && matchedProfileId !== 'ttl-default'
    }
  } catch (err: any) {
    logger.warn('dns', `Не удалось получить текущий TTL: ${err.message}`)
    return { ttl: 64, hopLimit: 64, isCustom: false }
  }
}

export async function applyTtlProfile(profileId: string): Promise<{ success: boolean; message: string }> {
  const profile = TTL_PROFILES.find(p => p.id === profileId)
  if (!profile) {
    logger.error('dns', `TTL-профиль "${profileId}" не найден в каталоге`)
    return { success: false, message: 'TTL-профиль не найден.' }
  }

  logger.info('dns', `Установка TTL=${profile.value} (net.inet.ip.ttl / net.inet6.ip6.hlim)...`)

  try {
    const prompt = `MacFreeSpace запрашивает разрешение на изменение TTL пакетов (${profile.value})`
    const output = await runWithAdmin(
      `sysctl -w net.inet.ip.ttl=${profile.value}; sysctl -w net.inet6.ip6.hlim=${profile.value}`,
      prompt
    )

    const msg = output.trim() || `net.inet.ip.ttl: 64 -> ${profile.value}, net.inet6.ip6.hlim: 64 -> ${profile.value}`
    logger.success('dns', `TTL пакетов успешно изменён: ${msg}`, { ttl: profile.value, profile: profile.name })
    return { success: true, message: `TTL пакетов успешно изменён: ${msg}` }
  } catch (err: any) {
    logger.error('dns', `Ошибка изменения TTL: ${err.message}`)
    return {
      success: false,
      message: err.message || 'Ошибка изменения TTL (требуются права администратора).'
    }
  }
}