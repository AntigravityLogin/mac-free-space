import React, { useEffect, useState } from 'react'
import { HardDrive, Sparkles, RefreshCw, AlertCircle, ArrowUpRight, ShieldCheck, Ghost, Smartphone, Rocket, LayoutGrid, Cpu, Activity, Image, Download, Globe, Search, PieChart } from 'lucide-react'
import { DiskInfo, SystemMetrics } from '../../types'
import { formatBytes } from '../utils/format'
import { TabType } from './Sidebar'

interface DashboardProps {
  onNavigate: (tab: TabType) => void
}

export const Dashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const [diskInfo, setDiskInfo] = useState<DiskInfo | null>(null)
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [spotlightStatus, setSpotlightStatus] = useState<string | null>(null)
  const [spotlightLoading, setSpotlightLoading] = useState(false)
  const [ramPurging, setRamPurging] = useState(false)
  const [ramPurgeMessage, setRamPurgeMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cleanupHistory, setCleanupHistory] = useState<Array<{ timestamp: number; source: string; freedBytes: number; itemCount: number; permanent: boolean }>>([])

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      if (window.electronAPI) {
        const disk = window.electronAPI.getDiskUsage ? await window.electronAPI.getDiskUsage() : null
        setDiskInfo(disk)

        if (window.electronAPI.getSystemMetrics) {
          const sys = await window.electronAPI.getSystemMetrics()
          setMetrics(sys)
        }

        if (window.electronAPI.getCleanupHistory) {
          try {
            const history = await window.electronAPI.getCleanupHistory()
            if (Array.isArray(history)) setCleanupHistory(history)
          } catch {
            // history is best-effort
          }
        }
      } else {
        setError('Мост Electron API не инициализирован.')
      }
    } catch (e: any) {
      window.electronAPI?.log?.('error', 'ui', '[Dashboard] Error fetching stats:' + ': ' + String(e))
      setError(e.message || 'Ошибка получения информации о системе')
    } finally {
      setLoading(false)
    }
  }

  const handlePurgeRAM = async () => {
    if (!window.electronAPI?.purgeRAM || ramPurging) return
    setRamPurging(true)
    try {
      const res = await window.electronAPI.purgeRAM()
      if (res.freedBytes > 0) {
        setRamPurgeMessage(`Освобождено ${formatBytes(res.freedBytes)} ОЗУ!`)
      } else {
        setRamPurgeMessage('Кэши ОЗУ очищены!')
      }
      setTimeout(() => setRamPurgeMessage(null), 4000)
      if (window.electronAPI.getSystemMetrics) {
        const updated = await window.electronAPI.getSystemMetrics()
        setMetrics(updated)
      }
    } catch (e: any) {
      window.electronAPI?.log?.('error', 'ui', 'RAM purge failed: ' + String(e))
      setRamPurgeMessage('Ошибка очистки ОЗУ')
      setTimeout(() => setRamPurgeMessage(null), 4000)
    } finally {
      setRamPurging(false)
    }
  }

  const handleRebuildSpotlight = async () => {
    if (!window.electronAPI?.rebuildSpotlight || spotlightLoading) return
    setSpotlightLoading(true)
    setSpotlightStatus('Запрос прав...')
    try {
      const res = await window.electronAPI.rebuildSpotlight()
      setSpotlightStatus(res.message)
      setTimeout(() => setSpotlightStatus(null), 5000)
    } catch (e: any) {
      setSpotlightStatus('Ошибка: ' + e.message)
      setTimeout(() => setSpotlightStatus(null), 5000)
    } finally {
      setSpotlightLoading(false)
    }
  }

  useEffect(() => {
    loadData()
    const timer = setInterval(() => {
      if (window.electronAPI?.getSystemMetrics) {
        window.electronAPI.getSystemMetrics().then(setMetrics).catch(() => {})
      }
    }, 5000)
    return () => clearInterval(timer)
  }, [])

  const usedPercentage = diskInfo?.usedPercentage || 0
  const freeBytes = diskInfo?.freeBytes || 0
  const usedBytes = diskInfo?.usedBytes || 0
  const totalBytes = diskInfo?.totalBytes || 0

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Обзор диска и системы</h2>
          <p className="text-sm text-zinc-400 mt-0.5">Мониторинг накопителя, памяти, процессора и состояния macOS</p>
        </div>
        <button
          onClick={loadData}
          disabled={loading}
          className="p-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 transition flex items-center gap-2 text-xs font-medium border border-zinc-700/60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Обновить</span>
        </button>
      </div>

      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-2xl flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Storage Gauge Card */}
      <div className="relative overflow-hidden bg-gradient-to-b from-zinc-850 to-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-xl">
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-3 flex-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-400">
              <HardDrive className="w-4 h-4" />
              <span>{diskInfo?.filesystem || 'Macintosh HD'}</span>
            </div>
            <div>
              <div className="text-3xl font-extrabold text-white tracking-tight">
                {formatBytes(freeBytes)} <span className="text-lg font-medium text-zinc-400">свободно</span>
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                из {formatBytes(totalBytes)} общего объема хранилища
              </p>
            </div>

            {/* Storage Progress Bar */}
            <div className="space-y-1.5 pt-2">
              <div className="w-full h-3.5 bg-zinc-800/80 rounded-full overflow-hidden p-0.5 border border-zinc-700/50">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    usedPercentage > 90
                      ? 'bg-rose-500'
                      : usedPercentage > 75
                      ? 'bg-amber-500'
                      : 'bg-gradient-to-r from-blue-500 to-indigo-500'
                  }`}
                  style={{ width: `${Math.max(2, usedPercentage)}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-zinc-400 font-medium">
                <span>Занято: {formatBytes(usedBytes)} ({usedPercentage}%)</span>
                <span>Свободно: {formatBytes(freeBytes)}</span>
              </div>
              {diskInfo?.isAPFS && diskInfo.systemBytes && diskInfo.dataBytes ? (
                <div className="flex items-center gap-3 text-[10px] text-zinc-500 pt-0.5 font-mono">
                  <span>Система (SSV): <strong className="text-zinc-400 font-semibold">{formatBytes(diskInfo.systemBytes)}</strong></span>
                  <span>•</span>
                  <span>Данные (Data): <strong className="text-zinc-400 font-semibold">{formatBytes(diskInfo.dataBytes)}</strong></span>
                  {diskInfo.vmBytes ? (
                    <>
                      <span>•</span>
                      <span>VM/Swap: <strong className="text-zinc-400 font-semibold">{formatBytes(diskInfo.vmBytes)}</strong></span>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {/* Quick Actions in Hero */}
          <div className="flex flex-col gap-2.5 min-w-[220px]">
            <div className="p-3.5 bg-indigo-600/10 border border-indigo-500/30 rounded-2xl text-center space-y-2">
              <div className="flex items-center justify-center gap-2 text-indigo-400 font-semibold text-xs">
                <PieChart className="w-4 h-4" />
                <span>Куда делось место?</span>
              </div>
              <p className="text-[10px] text-zinc-400">Расшифровка System Data</p>
              <button
                onClick={() => onNavigate('where-space-went')}
                className="w-full py-1.5 px-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition shadow-md shadow-indigo-600/30"
              >
                Анализ хранилища
              </button>
            </div>

            <button
              onClick={() => onNavigate('smart-clean')}
              className="w-full py-2 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-medium border border-zinc-700/60 transition flex items-center justify-center gap-2"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-400" />
              <span>Умная очистка</span>
            </button>
          </div>
        </div>
      </div>

      {/* Real-time Hardware Metrics (RAM & CPU) */}
      {metrics && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 bg-indigo-500/10 text-indigo-400 rounded-xl border border-indigo-500/20 flex-shrink-0">
                <Activity className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-400">Оперативная память (RAM)</span>
                  {ramPurgeMessage && (
                    <span className="text-[10px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-1.5 py-0.2 rounded">
                      {ramPurgeMessage}
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold text-white">
                  {formatBytes(metrics.usedRamBytes)} / {formatBytes(metrics.totalRamBytes)}
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">Свободно: {formatBytes(metrics.freeRamBytes)}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="text-lg font-extrabold text-indigo-400 font-mono">{metrics.ramUsagePercentage}%</span>
              <button
                onClick={() => onNavigate('memory')}
                className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold border border-zinc-700 transition flex items-center gap-1.5"
                title="Перейти к глубокому анализу памяти и утечек"
              >
                <span>Разбор</span>
                <ArrowUpRight className="w-3 h-3 text-zinc-400" />
              </button>
              <button
                onClick={handlePurgeRAM}
                disabled={ramPurging}
                className="px-2.5 py-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 disabled:opacity-40 text-indigo-300 rounded-xl text-xs font-semibold border border-indigo-500/30 transition flex items-center gap-1.5"
                title="Сбросить неактивные страницы памяти и кэши (purge)"
              >
                <RefreshCw className={`w-3 h-3 ${ramPurging ? 'animate-spin' : ''}`} />
                <span>{ramPurging ? 'Сброс...' : 'Purge'}</span>
              </button>
            </div>
          </div>

          <div className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-cyan-500/10 text-cyan-400 rounded-xl border border-cyan-500/20">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-zinc-400">Процессор (CPU)</div>
                <div className="text-sm font-bold text-white">
                  {metrics.cpuModel ? metrics.cpuModel.split('@')[0].trim() : 'Apple Silicon / Intel'}
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">Ядер: {metrics.cpuCores}</div>
              </div>
            </div>
            <div className="text-right">
              <span className="text-lg font-extrabold text-cyan-400 font-mono">{metrics.cpuUsagePercentage}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Spotlight Rebuild Action Banner */}
      <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-2xl p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
            <Search className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-semibold text-white">Переиндексация Spotlight</div>
            <div className="text-[11px] text-zinc-400">Устраняет неверный подсчёт места в «Об этом Mac» и ускоряет системный поиск.</div>
          </div>
        </div>
        <button
          onClick={handleRebuildSpotlight}
          disabled={spotlightLoading}
          className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 text-xs font-medium rounded-xl border border-zinc-700/60 transition flex items-center gap-1.5 flex-shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${spotlightLoading ? 'animate-spin text-amber-400' : ''}`} />
          <span>{spotlightStatus || 'Переиндексировать'}</span>
        </button>
      </div>

      {/* Cleanup History */}
      {cleanupHistory.length > 0 && (
        <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-white">История очисток</div>
              <div className="text-[11px] text-zinc-400">
                Освобождено всего: {formatBytes(cleanupHistory.reduce((acc, e) => acc + (e.freedBytes || 0), 0))} · операций: {cleanupHistory.length}
              </div>
            </div>
            <button
              onClick={async () => {
                try {
                  await window.electronAPI.clearCleanupHistory()
                  setCleanupHistory([])
                } catch {}
              }}
              className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium rounded-xl border border-zinc-700/60 transition"
            >
              Очистить историю
            </button>
          </div>
          {/* Last 14 operations as proportional bars */}
          <div className="flex items-end gap-1 h-14">
            {[...cleanupHistory.slice(0, 14)].reverse().map((entry, idx) => {
              const max = Math.max(...cleanupHistory.slice(0, 14).map((e) => e.freedBytes || 0), 1)
              const h = Math.max(8, Math.round(((entry.freedBytes || 0) / max) * 100))
              return (
                <div
                  key={`${entry.timestamp}-${idx}`}
                  title={`${new Date(entry.timestamp).toLocaleString()}: ${formatBytes(entry.freedBytes || 0)} (${entry.itemCount} эл.)`}
                  className="flex-1 rounded-t-md bg-gradient-to-t from-emerald-600/70 to-emerald-400/80 min-w-[6px]"
                  style={{ height: `${h}%` }}
                />
              )
            })}
          </div>
          <div className="space-y-1 max-h-32 overflow-y-auto">
            {cleanupHistory.slice(0, 5).map((entry, idx) => (
              <div key={`${entry.timestamp}-row-${idx}`} className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>{new Date(entry.timestamp).toLocaleString()} · {entry.source}</span>
                <span className="font-mono text-emerald-300">{formatBytes(entry.freedBytes || 0)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Feature Navigation Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
        <div
          onClick={() => onNavigate('applications')}
          className="group cursor-pointer bg-zinc-900/60 hover:bg-zinc-850/80 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="p-2 bg-blue-500/10 text-blue-400 rounded-xl border border-blue-500/20">
              <LayoutGrid className="w-4 h-4" />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white">Программы</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Размеры `.app` и удаление</p>
          </div>
        </div>

        <div
          onClick={() => onNavigate('orphaned')}
          className="group cursor-pointer bg-zinc-900/60 hover:bg-zinc-850/80 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="p-2 bg-rose-500/10 text-rose-400 rounded-xl border border-rose-500/20">
              <Ghost className="w-4 h-4" />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white">Остатки удаленных</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Хвосты старых приложений</p>
          </div>
        </div>

        <div
          onClick={() => onNavigate('browsers')}
          className="group cursor-pointer bg-zinc-900/60 hover:bg-zinc-850/80 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="p-2 bg-teal-500/10 text-teal-400 rounded-xl border border-teal-500/20">
              <Globe className="w-4 h-4" />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white">Кэши браузеров</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Safari, Chrome, Edge, Arc</p>
          </div>
        </div>

        <div
          onClick={() => onNavigate('downloads')}
          className="group cursor-pointer bg-zinc-900/60 hover:bg-zinc-850/80 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="p-2 bg-sky-500/10 text-sky-400 rounded-xl border border-sky-500/20">
              <Download className="w-4 h-4" />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white">Очистка Загрузок</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Старые инсталляторы .dmg</p>
          </div>
        </div>

        <div
          onClick={() => onNavigate('similar-photos')}
          className="group cursor-pointer bg-zinc-900/60 hover:bg-zinc-850/80 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="p-2 bg-pink-500/10 text-pink-400 rounded-xl border border-pink-500/20">
              <Image className="w-4 h-4" />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white">Похожие фото</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Поиск серий снимков dHash</p>
          </div>
        </div>

        <div
          onClick={() => onNavigate('mobilesync')}
          className="group cursor-pointer bg-zinc-900/60 hover:bg-zinc-850/80 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="p-2 bg-orange-500/10 text-orange-400 rounded-xl border border-orange-500/20">
              <Smartphone className="w-4 h-4" />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white">Бэкапы iPhone / iPad</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Скрытые резервные копии</p>
          </div>
        </div>

        <div
          onClick={() => onNavigate('startup')}
          className="group cursor-pointer bg-zinc-900/60 hover:bg-zinc-850/80 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="p-2 bg-yellow-500/10 text-yellow-400 rounded-xl border border-yellow-500/20">
              <Rocket className="w-4 h-4" />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white">Автозагрузка</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">LaunchAgents и демоны</p>
          </div>
        </div>

        <div
          onClick={() => onNavigate('dev-clean')}
          className="group cursor-pointer bg-zinc-900/60 hover:bg-zinc-850/80 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="p-2 bg-emerald-500/10 text-emerald-400 rounded-xl border border-emerald-500/20">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white">Для разработчиков</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Xcode, npm, pip, brew</p>
          </div>
        </div>

        <div
          onClick={() => onNavigate('large-files')}
          className="group cursor-pointer bg-zinc-900/60 hover:bg-zinc-850/80 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="p-2 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
              <HardDrive className="w-4 h-4" />
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white transition" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-white">Большие файлы</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Поиск файлов от 100 МБ</p>
          </div>
        </div>
      </div>
    </div>
  )
}
