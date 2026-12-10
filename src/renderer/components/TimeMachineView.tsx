import React, { useState, useEffect } from 'react'
import { Clock, Globe, Trash2, RefreshCw, CheckCircle2, Zap, Check, Wifi, Radio, Gauge, Bot, Activity } from 'lucide-react'
import { LocalSnapshot, DnsProfile, DnsStatus, TtlProfile, TtlStatus } from '../../types'

export const TimeMachineView: React.FC = () => {
  const [snapshots, setSnapshots] = useState<LocalSnapshot[]>([])
  const [dnsProfiles, setDnsProfiles] = useState<DnsProfile[]>([])
  const [aiDnsProfiles, setAiDnsProfiles] = useState<DnsProfile[]>([])
  const [ttlProfiles, setTtlProfiles] = useState<TtlProfile[]>([])
  const [dnsStatus, setDnsStatus] = useState<DnsStatus | null>(null)
  const [ttlStatus, setTtlStatus] = useState<TtlStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [dnsLoading, setDnsLoading] = useState(false)
  const [ttlLoading, setTtlLoading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [flushingDNS, setFlushingDNS] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const loadData = async () => {
    setLoading(true)
    try {
      if (window.electronAPI) {
        const [snaps, profiles, status, aiProfiles, ttlP, ttlS] = await Promise.all([
          window.electronAPI.listSnapshots ? window.electronAPI.listSnapshots() : [],
          window.electronAPI.getDnsProfiles ? window.electronAPI.getDnsProfiles() : [],
          window.electronAPI.getDnsStatus ? window.electronAPI.getDnsStatus() : null,
          window.electronAPI.getAiDnsProfiles ? window.electronAPI.getAiDnsProfiles() : [],
          window.electronAPI.getTtlProfiles ? window.electronAPI.getTtlProfiles() : [],
          window.electronAPI.getTtlStatus ? window.electronAPI.getTtlStatus() : null
        ])
        setSnapshots(snaps)
        setDnsProfiles(profiles)
        setDnsStatus(status)
        setAiDnsProfiles(aiProfiles)
        setTtlProfiles(ttlP)
        setTtlStatus(ttlS)
      }
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleApplyDns = async (profileId: string | null) => {
    setDnsLoading(true)
    setMessage(null)
    try {
      if (window.electronAPI?.applyDns) {
        const res = await window.electronAPI.applyDns(profileId)
        setMessage(res.message)
        const updatedStatus = await window.electronAPI.getDnsStatus()
        setDnsStatus(updatedStatus)
      }
    } catch (e: any) {
      setMessage(`Ошибка: ${e.message}`)
    } finally {
      setDnsLoading(false)
    }
  }

  const handleApplyTtl = async (profileId: string) => {
    setTtlLoading(true)
    setMessage(null)
    try {
      if (window.electronAPI?.applyTtl) {
        const res = await window.electronAPI.applyTtl(profileId)
        setMessage(res.message)
        const updatedTtl = await window.electronAPI.getTtlStatus()
        setTtlStatus(updatedTtl)
      }
    } catch (e: any) {
      setMessage(`Ошибка: ${e.message}`)
    } finally {
      setTtlLoading(false)
    }
  }

  const handleDeleteSnapshot = async (snapshot: LocalSnapshot) => {
    setDeletingId(snapshot.id)
    setMessage(null)
    try {
      const res = await window.electronAPI.deleteSnapshot(snapshot.date)
      setMessage(res.message || 'Снимок успешно удален')
      const snaps = await window.electronAPI.listSnapshots()
      setSnapshots(snaps)
    } catch (e: any) {
      setMessage(`Ошибка: ${e.message}`)
    } finally {
      setDeletingId(null)
    }
  }

  const handleFlushDNS = async () => {
    setFlushingDNS(true)
    setMessage(null)
    try {
      const res = await window.electronAPI.flushDNS()
      setMessage(res.message || 'DNS кэш успешно очищен')
    } catch (e: any) {
      setMessage(`Ошибка: ${e.message}`)
    } finally {
      setFlushingDNS(false)
    }
  }

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <Globe className="w-6 h-6 text-sky-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">DNS Менеджер & Time Machine</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Установка быстрых и защищённых DNS-серверов, сброс кэша и управление снимками APFS
          </p>
        </div>
        <button
          onClick={loadData}
          disabled={loading || dnsLoading}
          className="px-3.5 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 transition flex items-center gap-2 text-xs font-medium border border-zinc-700/60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Обновить</span>
        </button>
      </div>

      {message && (
        <div className="p-4 bg-sky-500/10 border border-sky-500/20 text-sky-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Current Active DNS Status Banner */}
      {dnsStatus && (
        <div className="bg-gradient-to-r from-sky-950/40 via-zinc-900 to-zinc-900 border border-sky-500/30 rounded-3xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400 flex-shrink-0">
              <Radio className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-400">Сетевой интерфейс:</span>
                <span className="text-xs font-semibold text-white px-2 py-0.5 bg-zinc-800 rounded-md font-mono">
                  {dnsStatus.activeInterface}
                </span>
                {dnsStatus.isCustom ? (
                  <span className="text-[10px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-2 py-0.5 rounded-full font-medium">
                    Пользовательский DNS
                  </span>
                ) : (
                  <span className="text-[10px] bg-zinc-800 text-zinc-400 border border-zinc-700 px-2 py-0.5 rounded-full font-medium">
                    По умолчанию (DHCP / Без кастомного DNS)
                  </span>
                )}
              </div>
              <div className="text-base font-bold text-white mt-1">
                {dnsStatus.currentServers.length > 0 ? (
                  <span className="font-mono text-sky-300">{dnsStatus.currentServers.join('  •  ')}</span>
                ) : (
                  <span className="text-zinc-300">Автоматически от роутера / провайдера (DHCP)</span>
                )}
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2 w-full md:w-auto">
            {dnsStatus.isCustom && (
              <button
                onClick={() => handleApplyDns(null)}
                disabled={dnsLoading}
                className="flex-1 md:flex-none px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium border border-zinc-700/60 transition flex items-center justify-center gap-1.5"
                title="Сбросить DNS на настройки роутера"
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Сбросить на DHCP (Без DNS)</span>
              </button>
            )}

            <button
              onClick={handleFlushDNS}
              disabled={flushingDNS}
              className="flex-1 md:flex-none px-3.5 py-2 bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 rounded-xl text-xs font-semibold border border-sky-500/30 transition flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${flushingDNS ? 'animate-spin' : ''}`} />
              <span>Очистить кэш DNS</span>
            </button>
          </div>
        </div>
      )}

      {/* TTL Manager (DPI Bypass) */}
      {ttlStatus && ttlProfiles.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Gauge className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-white">TTL пакетов (обход DPI-блокировок)</h3>
              {ttlStatus.isCustom ? (
                <span className="text-[10px] bg-amber-500/10 text-amber-300 border border-amber-500/20 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                  <Zap className="w-2.5 h-2.5" />
                  Обход активен
                </span>
              ) : (
                <span className="text-[10px] bg-zinc-800 text-zinc-400 border border-zinc-700 px-2 py-0.5 rounded-full font-medium">
                  Стандартный маршрут
                </span>
              )}
            </div>
            <span className="text-xs text-zinc-400">sysctl net.inet.ip.ttl</span>
          </div>

          <div className="bg-gradient-to-r from-amber-950/30 via-zinc-900 to-zinc-900 border border-amber-500/25 rounded-3xl p-5">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 flex-shrink-0">
                  <Activity className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-400">IPv4 TTL:</span>
                    <span className="text-xs font-bold text-amber-300 px-2 py-0.5 bg-zinc-800 rounded-md font-mono">
                      net.inet.ip.ttl = {ttlStatus.ttl}
                    </span>
                    <span className="text-xs text-zinc-400">IPv6:</span>
                    <span className="text-xs font-bold text-amber-300 px-2 py-0.5 bg-zinc-800 rounded-md font-mono">
                      net.inet6.ip6.hlim = {ttlStatus.hopLimit}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 mt-1.5">
                    Пакеты с TTL 65 не отсекаются на 65-м транзитном узле при подмене маршрута провайдером
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
              {ttlProfiles.map((p) => {
                const isCurrent = ttlStatus.matchedProfileId === p.id || ttlStatus.ttl === p.value

                return (
                  <button
                    key={p.id}
                    onClick={() => !isCurrent && handleApplyTtl(p.id)}
                    disabled={ttlLoading || isCurrent}
                    className={`p-3.5 rounded-2xl border text-left transition ${
                      isCurrent
                        ? 'bg-amber-950/30 border-amber-500/40 shadow-lg shadow-amber-950/20'
                        : 'bg-zinc-900/60 border-zinc-800 hover:border-amber-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-sm font-bold text-white">{p.name}</span>
                      {isCurrent ? (
                        <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          Активен
                        </span>
                      ) : (
                        <span className="text-[10px] text-zinc-500 font-mono">TTL {p.value}</span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 leading-snug">{p.description}</p>
                    {!isCurrent && (
                      <div className="mt-2.5 flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-amber-400">
                          {ttlLoading ? 'Применение...' : 'Установить TTL ' + p.value}
                        </span>
                        <span className="text-[10px] text-zinc-600">⚠ потребует пароль администратора</span>
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* AI-DNS Profiles Grid (Gemini / Antigravity) */}
      {aiDnsProfiles.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-violet-400" />
              <h3 className="text-sm font-semibold text-white">DNS для ИИ (Gemini / Antigravity из России)</h3>
            </div>
            <span className="text-xs text-zinc-400">Доступ к api эндпоинтам Google AI</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {aiDnsProfiles.map((p) => {
              const isCurrent = dnsStatus?.matchedProfileId === p.id || (dnsStatus?.currentServers.includes(p.primaryIpv4))

              return (
                <div
                  key={p.id}
                  className={`p-4 rounded-2xl border transition flex flex-col justify-between space-y-3 ${
                    isCurrent
                      ? 'bg-violet-950/20 border-violet-500/40 shadow-lg shadow-violet-950/30'
                      : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{p.name}</span>
                        {p.recommended && (
                          <span className="text-[9px] bg-amber-500/10 text-amber-300 border border-amber-500/20 px-1.5 py-0.2 rounded font-medium">
                            Рекомендуем
                          </span>
                        )}
                      </div>

                      {isCurrent && (
                        <span className="text-[10px] bg-violet-500/20 text-violet-300 border border-violet-500/40 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          <span>Активен</span>
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-zinc-400">{p.description}</p>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div className="space-y-0.5 font-mono text-[11px] text-zinc-300">
                      <div>Основной: <strong className="text-white">{p.primaryIpv4}</strong></div>
                      {p.dohUrl && (
                        <div className="text-zinc-400 text-[10px] truncate max-w-[200px]" title={p.dohUrl}>
                          DoH: <span className="text-violet-300">{p.dohUrl}</span>
                        </div>
                      )}
                      {p.secondaryIpv4 && !p.dohUrl && (
                        <div className="text-zinc-500">Запасной: {p.secondaryIpv4}</div>
                      )}
                    </div>

                    <button
                      onClick={() => handleApplyDns(p.id)}
                      disabled={dnsLoading || isCurrent}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                        isCurrent
                          ? 'bg-zinc-800 text-zinc-500 cursor-default'
                          : 'bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-600/20'
                      }`}
                    >
                      {isCurrent ? 'Установлен' : 'Установить'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Popular DNS Profiles Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">Популярные DNS серверы</h3>
          </div>
          <span className="text-xs text-zinc-400">Установка в один клик</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {dnsProfiles.map((p) => {
            const isCurrent = dnsStatus?.matchedProfileId === p.id || (dnsStatus?.currentServers.includes(p.primaryIpv4))

            return (
              <div
                key={p.id}
                className={`p-4 rounded-2xl border transition flex flex-col justify-between space-y-3 ${
                  isCurrent
                    ? 'bg-sky-950/20 border-sky-500/40 shadow-lg shadow-sky-950/30'
                    : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">{p.name}</span>
                      {p.recommended && (
                        <span className="text-[9px] bg-amber-500/10 text-amber-300 border border-amber-500/20 px-1.5 py-0.2 rounded font-medium">
                          Рекомендуем
                        </span>
                      )}
                    </div>

                    {isCurrent && (
                      <span className="text-[10px] bg-sky-500/20 text-sky-300 border border-sky-500/40 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        <span>Активен</span>
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-zinc-400">{p.description}</p>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="space-y-0.5 font-mono text-[11px] text-zinc-300">
                    <div>Основной: <strong className="text-white">{p.primaryIpv4}</strong></div>
                    {p.secondaryIpv4 && (
                      <div className="text-zinc-500">Запасной: {p.secondaryIpv4}</div>
                    )}
                  </div>

                  <button
                    onClick={() => handleApplyDns(p.id)}
                    disabled={dnsLoading || isCurrent}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                      isCurrent
                        ? 'bg-zinc-800 text-zinc-500 cursor-default'
                        : 'bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20'
                    }`}
                  >
                    {isCurrent ? 'Установлен' : 'Установить'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Time Machine Local Snapshots Section */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-purple-400" />
            <h3 className="text-sm font-semibold text-white">Локальные снимки Time Machine (APFS Snapshots)</h3>
          </div>
          <span className="text-xs text-zinc-400">Скрытые резервные копии диска</span>
        </div>

        <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-zinc-400 space-y-2">
              <RefreshCw className="w-5 h-5 animate-spin mx-auto text-purple-400" />
              <p className="text-xs">Запрос снимков APFS...</p>
            </div>
          ) : snapshots.length === 0 ? (
            <div className="p-8 text-center text-zinc-400">
              <CheckCircle2 className="w-6 h-6 mx-auto text-emerald-400 mb-2" />
              <p className="text-sm font-semibold text-white">Локальных снимков APFS не обнаружено</p>
              <p className="text-xs text-zinc-500 mt-0.5">Дисковое пространство свободно от скрытых снэпшотов.</p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/60">
              {snapshots.map((snap) => (
                <div key={snap.id} className="p-4 flex items-center justify-between text-xs hover:bg-zinc-800/40 transition">
                  <div>
                    <span className="text-white font-mono font-medium">{snap.id}</span>
                    <p className="text-zinc-500 mt-0.5">Дата снимка: {snap.date}</p>
                  </div>
                  <button
                    onClick={() => handleDeleteSnapshot(snap)}
                    disabled={deletingId === snap.id}
                    className="px-3 py-1.5 bg-rose-600/20 hover:bg-rose-600/30 text-rose-400 border border-rose-500/30 rounded-xl transition flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{deletingId === snap.id ? 'Удаление...' : 'Удалить снимок'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
