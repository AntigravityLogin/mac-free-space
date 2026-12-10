import React, { useEffect, useState, useMemo } from 'react'
import {
  Activity,
  RefreshCw,
  Zap,
  AlertTriangle,
  Flame,
  Globe,
  Code2,
  Terminal,
  Layers,
  ChevronDown,
  ChevronRight,
  XCircle,
  Search,
  CheckCircle2,
  HardDrive,
  LayoutGrid,
  ShieldAlert,
  Play,
  Pause
} from 'lucide-react'
import { MemoryDetailedInfo, ProcessMemoryInfo } from '../../types'
import { formatBytes } from '../utils/format'

export const MemoryView: React.FC = () => {
  const [memoryInfo, setMemoryInfo] = useState<MemoryDetailedInfo | null>(null)
  const [processes, setProcesses] = useState<ProcessMemoryInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [expandedPids, setExpandedPids] = useState<Set<number>>(new Set())

  // Actions & status states
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'warn' | 'error'; text: string } | null>(null)
  
  // Kill confirm modal
  const [targetKillProc, setTargetKillProc] = useState<{ proc: ProcessMemoryInfo; isGroup: boolean } | null>(null)
  const [isKilling, setIsKilling] = useState(false)

  const fetchData = async (isInitial = false) => {
    if (isInitial) setLoading(true)
    try {
      if (window.electronAPI) {
        const [mem, procs] = await Promise.all([
          window.electronAPI.getDetailedMemoryInfo ? window.electronAPI.getDetailedMemoryInfo() : null,
          window.electronAPI.getProcessesMemory ? window.electronAPI.getProcessesMemory() : []
        ])
        if (mem) setMemoryInfo(mem)
        if (procs) setProcesses(procs)
      }
    } catch (e: any) {
      window.electronAPI?.log?.('error', 'ui', '[MemoryView] Error fetching data:' + ': ' + String(e))
    } finally {
      if (isInitial) setLoading(false)
    }
  }

  useEffect(() => {
    fetchData(true)
  }, [])

  useEffect(() => {
    if (!autoRefresh) return
    const interval = setInterval(() => {
      fetchData(false)
    }, 3000)
    return () => clearInterval(interval)
  }, [autoRefresh])

  const toggleExpand = (pid: number) => {
    setExpandedPids((prev) => {
      const next = new Set(prev)
      if (next.has(pid)) next.delete(pid)
      else next.add(pid)
      return next
    })
  }

  const handleExecuteAction = async (actionId: string, label: string) => {
    if (actionLoading) return
    setActionLoading(actionId)
    setStatusMessage(null)
    try {
      let res: { success: boolean; message: string } | undefined
      if (window.electronAPI?.executeMemoryAction) {
        res = await window.electronAPI.executeMemoryAction(actionId)
      } else if (actionId === 'purge' && window.electronAPI?.purgeRAM) {
        const pRes = await window.electronAPI.purgeRAM()
        res = {
          success: true,
          message: pRes.freedBytes > 0
            ? `Освобождено ${formatBytes(pRes.freedBytes)} оперативной памяти!`
            : 'Кэши оперативной памяти успешно сброшены.'
        }
      } else {
        throw new Error('Функция недоступна. Пожалуйста, перезапустите приложение.')
      }

      if (res && res.success) {
        setStatusMessage({ type: 'success', text: res.message })
      } else {
        setStatusMessage({ type: 'error', text: res?.message || `Ошибка выполнения: ${label}` })
      }
      setTimeout(() => {
        fetchData(false)
      }, 600)
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || `Ошибка выполнения: ${label}` })
    } finally {
      setActionLoading(null)
      setTimeout(() => setStatusMessage(null), 5000)
    }
  }

  const handleConfirmKill = async () => {
    if (!targetKillProc || !window.electronAPI) return
    setIsKilling(true)
    try {
      const { proc, isGroup } = targetKillProc
      let res
      if (isGroup && proc.children && proc.children.length > 0) {
        const pids = proc.children.map((c) => c.pid)
        res = await window.electronAPI.killProcessGroup(pids, true)
      } else {
        res = await window.electronAPI.killProcess(proc.pid, true)
      }

      if (res.success) {
        setStatusMessage({ type: 'success', text: res.message })
      } else {
        setStatusMessage({ type: 'warn', text: res.message })
      }
      setTargetKillProc(null)
      setTimeout(() => fetchData(false), 500)
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Ошибка завершения процесса' })
    } finally {
      setIsKilling(false)
      setTimeout(() => setStatusMessage(null), 5000)
    }
  }

  // Filtered and sorted processes
  const filteredProcesses = useMemo(() => {
    return processes.filter((p) => {
      // Search
      if (searchQuery) {
        const q = searchQuery.toLowerCase()
        const matchMain =
          p.name.toLowerCase().includes(q) ||
          p.command.toLowerCase().includes(q) ||
          p.user.toLowerCase().includes(q) ||
          p.pid.toString().includes(q)
        const matchChild = p.children?.some(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.command.toLowerCase().includes(q) ||
            c.pid.toString().includes(q)
        )
        if (!matchMain && !matchChild) return false
      }

      // Category
      if (selectedCategory === 'leaks') {
        return p.isLeakWarning
      }
      if (selectedCategory === 'app') {
        return p.category === 'app' || p.category === 'electron'
      }
      if (selectedCategory === 'browser') {
        return p.category === 'browser'
      }
      if (selectedCategory === 'dev') {
        return p.category === 'dev'
      }
      if (selectedCategory === 'system') {
        return p.category === 'system'
      }

      return true
    })
  }, [processes, searchQuery, selectedCategory])

  const leakCount = useMemo(() => {
    return processes.filter((p) => p.isLeakWarning).length
  }, [processes])

  // Memory Bar Breakdown Calculations
  const memorySegments = useMemo(() => {
    if (!memoryInfo || memoryInfo.totalRamBytes <= 0) return []
    const total = memoryInfo.totalRamBytes
    const appPct = (memoryInfo.appMemoryBytes / total) * 100
    const wiredPct = (memoryInfo.wiredRamBytes / total) * 100
    const compressedPct = (memoryInfo.compressedRamBytes / total) * 100
    const inactivePct = (memoryInfo.inactiveRamBytes / total) * 100
    const freePct = (memoryInfo.freeRamBytes / total) * 100

    return [
      { id: 'app', label: 'Приложения', bytes: memoryInfo.appMemoryBytes, pct: appPct, color: 'bg-blue-500', textColor: 'text-blue-400' },
      { id: 'wired', label: 'Занято ядром (Wired)', bytes: memoryInfo.wiredRamBytes, pct: wiredPct, color: 'bg-purple-500', textColor: 'text-purple-400' },
      { id: 'compressed', label: 'Сжатая память', bytes: memoryInfo.compressedRamBytes, pct: compressedPct, color: 'bg-amber-500', textColor: 'text-amber-400' },
      { id: 'inactive', label: 'Неактивная / Кэш', bytes: memoryInfo.inactiveRamBytes, pct: inactivePct, color: 'bg-cyan-500', textColor: 'text-cyan-400' },
      { id: 'free', label: 'Свободно', bytes: memoryInfo.freeRamBytes, pct: freePct, color: 'bg-emerald-500', textColor: 'text-emerald-400' }
    ]
  }, [memoryInfo])

  return (
    <div className="p-8 space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold text-white tracking-tight">Анализ и очистка памяти (RAM)</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              macOS Memory Engine
            </span>
          </div>
          <p className="text-sm text-zinc-400 mt-1">
            Детальная структура ОЗУ, выявление утечек памяти приложений и безопасные методы оптимизации
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={`px-3 py-2 rounded-xl text-xs font-medium border transition flex items-center gap-1.5 ${
              autoRefresh
                ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/30'
                : 'bg-zinc-800 text-zinc-400 border-zinc-700/60'
            }`}
            title={autoRefresh ? 'Автообновление включено (каждые 3 сек)' : 'Автообновление на паузе'}
          >
            {autoRefresh ? <Play className="w-3.5 h-3.5 fill-emerald-400" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{autoRefresh ? 'Авто 3с' : 'Пауза'}</span>
          </button>

          <button
            onClick={() => fetchData(false)}
            disabled={loading}
            className="p-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 transition flex items-center gap-2 text-xs font-medium border border-zinc-700/60"
            title="Обновить данные сейчас"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Обновить</span>
          </button>

          <button
            onClick={() => handleExecuteAction('purge', 'Сброс памяти')}
            disabled={!!actionLoading}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold text-xs shadow-lg shadow-blue-600/20 transition flex items-center gap-2"
          >
            <Zap className={`w-4 h-4 ${actionLoading === 'purge' ? 'animate-bounce' : ''}`} />
            <span>{actionLoading === 'purge' ? 'Очистка...' : 'Сброс RAM (Purge)'}</span>
          </button>
        </div>
      </div>

      {/* Status Alert Banner */}
      {statusMessage && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between text-sm animate-fade-in ${
            statusMessage.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : statusMessage.type === 'warn'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-3">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            onClick={() => setStatusMessage(null)}
            className="p-1 hover:bg-zinc-800/40 rounded-lg text-zinc-400 hover:text-white"
          >
            <XCircle className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Section: Real-time Memory Distribution Cards */}
      {memoryInfo && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Main RAM Map Card (Spans 2 cols) */}
          <div className="lg:col-span-2 bg-gradient-to-b from-zinc-850 to-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
                <Activity className="w-4 h-4" />
                <span>Физическая память (RAM)</span>
              </div>
              <div className="text-xs font-mono text-zinc-400">
                Всего: <strong className="text-white">{formatBytes(memoryInfo.totalRamBytes)}</strong>
              </div>
            </div>

            <div className="flex items-baseline justify-between">
              <div>
                <span className="text-3xl font-extrabold text-white tracking-tight">
                  {formatBytes(memoryInfo.usedRamBytes)}
                </span>
                <span className="text-sm font-medium text-zinc-400 ml-2">
                  занято ({memoryInfo.ramUsagePercentage}%)
                </span>
              </div>
              <div className="text-right">
                <span className="text-sm text-zinc-400">Свободно: </span>
                <span className="text-base font-bold text-emerald-400">
                  {formatBytes(memoryInfo.freeRamBytes)}
                </span>
              </div>
            </div>

            {/* Segmented Memory Progress Bar */}
            <div className="space-y-2">
              <div className="w-full h-4 bg-zinc-800 rounded-full overflow-hidden flex p-0.5 border border-zinc-700/60">
                {memorySegments.map((seg) =>
                  seg.pct > 0 ? (
                    <div
                      key={seg.id}
                      className={`h-full ${seg.color} first:rounded-l-full last:rounded-r-full transition-all duration-500`}
                      style={{ width: `${Math.max(1, seg.pct)}%` }}
                      title={`${seg.label}: ${formatBytes(seg.bytes)} (${seg.pct.toFixed(1)}%)`}
                    />
                  ) : null
                )}
              </div>

              {/* Legend Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
                {memorySegments.map((seg) => (
                  <div key={seg.id} className="flex items-center gap-2 text-xs">
                    <span className={`w-2.5 h-2.5 rounded-full ${seg.color} flex-shrink-0`} />
                    <span className="text-zinc-400 truncate">{seg.label}:</span>
                    <span className="text-zinc-200 font-semibold ml-auto">{formatBytes(seg.bytes)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Memory Pressure & Swap Card */}
          <div className="space-y-4">
            {/* Memory Pressure */}
            <div className="bg-zinc-900/80 border border-zinc-800 rounded-3xl p-5 shadow-lg space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                  <Flame className="w-4 h-4 text-amber-400" />
                  <span>Давление на память</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                    memoryInfo.memoryPressure === 'critical'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      : memoryInfo.memoryPressure === 'warning'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  }`}
                >
                  {memoryInfo.memoryPressure === 'critical'
                    ? 'Критическое'
                    : memoryInfo.memoryPressure === 'warning'
                    ? 'Повышенное'
                    : 'В норме'}
                </span>
              </div>

              <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    memoryInfo.memoryPressure === 'critical'
                      ? 'bg-rose-500'
                      : memoryInfo.memoryPressure === 'warning'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.max(8, memoryInfo.memoryPressurePercentage)}%` }}
                />
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                {memoryInfo.memoryPressure === 'critical'
                  ? 'macOS испытывает нехватку RAM и активно сбрасывает данные на диск (Swap).'
                  : memoryInfo.memoryPressure === 'warning'
                  ? 'Высокая нагрузка, приложения сжимают память в фоновом режиме.'
                  : 'Памяти достаточно, системные страницы быстро распределяются.'}
              </p>
            </div>

            {/* Swap File Info */}
            <div className="bg-zinc-900/80 border border-zinc-800 rounded-3xl p-5 shadow-lg space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-zinc-300 font-semibold">
                  <HardDrive className="w-4 h-4 text-blue-400" />
                  <span>Файл подкачки (Swap)</span>
                </div>
                <span className="font-mono text-zinc-300 font-bold">
                  {formatBytes(memoryInfo.swapUsedBytes)} / {formatBytes(memoryInfo.swapTotalBytes)}
                </span>
              </div>
              <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    memoryInfo.swapUsagePercentage > 80 ? 'bg-rose-500' : 'bg-blue-500'
                  }`}
                  style={{ width: `${Math.max(2, memoryInfo.swapUsagePercentage)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-zinc-500">
                <span>Свободно в Swap: {formatBytes(memoryInfo.swapFreeBytes)}</span>
                <span>{memoryInfo.swapUsagePercentage}% заполнено</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Memory Optimization Options & Quick Actions */}
      <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Zap className="w-4 h-4 text-yellow-400" />
            <span>Инструменты очистки и оптимизации памяти</span>
          </div>
          <span className="text-xs text-zinc-400">Быстрые сценарии освобождения RAM</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Action 1: Purge */}
          <div className="p-3.5 bg-zinc-850/60 border border-zinc-800 hover:border-zinc-700 rounded-2xl flex flex-col justify-between gap-3 transition">
            <div>
              <div className="flex items-center gap-2 font-semibold text-xs text-blue-400">
                <Zap className="w-3.5 h-3.5" />
                <span>Сброс неактивной памяти</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                Системный <code>purge</code> для очистки дискового кэша и неактивных страниц RAM.
              </p>
            </div>
            <button
              onClick={() => handleExecuteAction('purge', 'Purge RAM')}
              disabled={!!actionLoading}
              className="w-full py-1.5 px-3 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 rounded-xl text-xs font-semibold border border-blue-500/30 transition flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3 h-3 ${actionLoading === 'purge' ? 'animate-spin' : ''}`} />
              <span>Выполнить Purge</span>
            </button>
          </div>

          {/* Action 2: Restart Finder */}
          <div className="p-3.5 bg-zinc-850/60 border border-zinc-800 hover:border-zinc-700 rounded-2xl flex flex-col justify-between gap-3 transition">
            <div>
              <div className="flex items-center gap-2 font-semibold text-xs text-teal-400">
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Перезапуск Finder</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                Сбрасывает накопленные буферы окон, эскизов и кэши проводника без перезагрузки.
              </p>
            </div>
            <button
              onClick={() => handleExecuteAction('restart_finder', 'Finder')}
              disabled={!!actionLoading}
              className="w-full py-1.5 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-medium border border-zinc-700 transition flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3 h-3 ${actionLoading === 'restart_finder' ? 'animate-spin' : ''}`} />
              <span>Перезапустить</span>
            </button>
          </div>

          {/* Action 3: Restart QuickLook Daemon */}
          <div className="p-3.5 bg-zinc-850/60 border border-zinc-800 hover:border-zinc-700 rounded-2xl flex flex-col justify-between gap-3 transition">
            <div>
              <div className="flex items-center gap-2 font-semibold text-xs text-purple-400">
                <Layers className="w-3.5 h-3.5" />
                <span>Сброс QuickLook</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                Устраняет частые утечки памяти демонов предпросмотра медиа и картинок (пробел).
              </p>
            </div>
            <button
              onClick={() => handleExecuteAction('restart_quicklook', 'QuickLook')}
              disabled={!!actionLoading}
              className="w-full py-1.5 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-medium border border-zinc-700 transition flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3 h-3 ${actionLoading === 'restart_quicklook' ? 'animate-spin' : ''}`} />
              <span>Сбросить демоны</span>
            </button>
          </div>

          {/* Action 4: Restart Dock & UI */}
          <div className="p-3.5 bg-zinc-850/60 border border-zinc-800 hover:border-zinc-700 rounded-2xl flex flex-col justify-between gap-3 transition">
            <div>
              <div className="flex items-center gap-2 font-semibold text-xs text-amber-400">
                <Activity className="w-3.5 h-3.5" />
                <span>Перезапуск Dock</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1">
                Очищает графический буфер панели Dock, Mission Control и иконки приложений.
              </p>
            </div>
            <button
              onClick={() => handleExecuteAction('restart_dock', 'Dock')}
              disabled={!!actionLoading}
              className="w-full py-1.5 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-medium border border-zinc-700 transition flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3 h-3 ${actionLoading === 'restart_dock' ? 'animate-spin' : ''}`} />
              <span>Перезапустить</span>
            </button>
          </div>
        </div>
      </div>

      {/* "Where did memory go?" — Process Memory & Leak Analyzer */}
      <div className="bg-zinc-900/70 border border-zinc-800 rounded-3xl p-6 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <Search className="w-4 h-4 text-blue-400" />
              <span>Куда утекает память? — Анализатор процессов</span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Рейтинг потребителей ОЗУ с группировкой дочерних helper-процессов и детекцией утечек
            </p>
          </div>

          {/* Search Box */}
          <div className="relative min-w-[260px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              placeholder="Поиск по названию или PID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-4 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white text-xs"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition ${
              selectedCategory === 'all'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Все ({processes.length})
          </button>

          <button
            onClick={() => setSelectedCategory('leaks')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition flex items-center gap-1.5 ${
              selectedCategory === 'leaks'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
                : 'bg-zinc-800 text-rose-400 hover:bg-zinc-750'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Утечки & тяжелые</span>
            {leakCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500/30 text-rose-200">
                {leakCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setSelectedCategory('app')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition flex items-center gap-1.5 ${
              selectedCategory === 'app'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Программы</span>
          </button>

          <button
            onClick={() => setSelectedCategory('browser')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition flex items-center gap-1.5 ${
              selectedCategory === 'browser'
                ? 'bg-teal-600 text-white shadow-md shadow-teal-600/30'
                : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Браузеры</span>
          </button>

          <button
            onClick={() => setSelectedCategory('dev')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition flex items-center gap-1.5 ${
              selectedCategory === 'dev'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Разработка / Node</span>
          </button>

          <button
            onClick={() => setSelectedCategory('system')}
            className={`px-3 py-1 rounded-xl text-xs font-medium transition flex items-center gap-1.5 ${
              selectedCategory === 'system'
                ? 'bg-zinc-700 text-white'
                : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Системные службы</span>
          </button>
        </div>

        {/* Process Table */}
        <div className="border border-zinc-800 rounded-2xl overflow-hidden bg-zinc-950/50">
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-zinc-900/90 sticky top-0 z-10 text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Процесс / Приложение</th>
                  <th className="py-2.5 px-3 font-semibold">PID</th>
                  <th className="py-2.5 px-3 font-semibold">Память (RAM)</th>
                  <th className="py-2.5 px-3 font-semibold">CPU %</th>
                  <th className="py-2.5 px-3 font-semibold">Пользователь</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Действие</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {filteredProcesses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-zinc-500">
                      Процессы не найдены
                    </td>
                  </tr>
                ) : (
                  filteredProcesses.map((proc) => {
                    const totalBytes = proc.totalGroupRssBytes || proc.rssBytes
                    const isExpanded = expandedPids.has(proc.pid)
                    const hasChildren = proc.children && proc.children.length > 1

                    return (
                      <React.Fragment key={proc.pid}>
                        <tr
                          className={`hover:bg-zinc-850/60 transition group ${
                            proc.isLeakWarning ? 'bg-rose-950/10' : ''
                          }`}
                        >
                          {/* Name & Details */}
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2.5">
                              {hasChildren ? (
                                <button
                                  onClick={() => toggleExpand(proc.pid)}
                                  className="p-1 hover:bg-zinc-800 rounded text-zinc-400 hover:text-white transition"
                                  title="Показать дочерние процессы"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-blue-400" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              ) : (
                                <div className="w-5" />
                              )}

                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-white truncate max-w-xs">
                                    {proc.name}
                                  </span>

                                  {proc.childProcessCount && proc.childProcessCount > 1 && (
                                    <span className="px-1.5 py-0.2 rounded text-[10px] bg-zinc-800 text-zinc-400 font-mono">
                                      {proc.childProcessCount} проц.
                                    </span>
                                  )}

                                  {proc.isLeakWarning && (
                                    <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1">
                                      <Flame className="w-2.5 h-2.5" />
                                      <span>Высокое потребление</span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-zinc-500 truncate max-w-sm font-mono mt-0.5">
                                  {proc.path || proc.command}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* PID */}
                          <td className="py-2.5 px-3 font-mono text-zinc-400 text-[11px]">
                            {proc.pid}
                          </td>

                          {/* RAM usage */}
                          <td className="py-2.5 px-3">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`font-bold font-mono ${
                                    totalBytes > 1024 * 1024 * 1024
                                      ? 'text-rose-400'
                                      : totalBytes > 500 * 1024 * 1024
                                      ? 'text-amber-400'
                                      : 'text-zinc-200'
                                  }`}
                                >
                                  {formatBytes(totalBytes)}
                                </span>
                                <span className="text-[10px] text-zinc-500 font-mono">
                                  ({proc.memPercentage}%)
                                </span>
                              </div>
                              <div className="w-24 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    proc.memPercentage > 10
                                      ? 'bg-rose-500'
                                      : proc.memPercentage > 5
                                      ? 'bg-amber-500'
                                      : 'bg-blue-500'
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(4, proc.memPercentage * 4))}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          {/* CPU % */}
                          <td className="py-2.5 px-3 font-mono text-zinc-300 text-[11px]">
                            {proc.cpuPercentage}%
                          </td>

                          {/* User */}
                          <td className="py-2.5 px-3 text-zinc-400 text-[11px]">
                            {proc.user}
                          </td>

                          {/* Actions */}
                          <td className="py-2.5 px-4 text-right">
                            <button
                              onClick={() => setTargetKillProc({ proc, isGroup: hasChildren || false })}
                              className="px-2 py-1 bg-zinc-800 hover:bg-rose-900/40 text-zinc-400 hover:text-rose-300 rounded-lg border border-zinc-700/60 hover:border-rose-500/40 text-[11px] font-medium transition"
                              title={hasChildren ? 'Завершить всю группу процессов' : 'Завершить процесс'}
                            >
                              Завершить
                            </button>
                          </td>
                        </tr>

                        {/* Expanded Children Rows */}
                        {isExpanded &&
                          proc.children &&
                          proc.children.map((child) => (
                            <tr
                              key={child.pid}
                              className="bg-zinc-900/40 hover:bg-zinc-850/40 transition text-[11px]"
                            >
                              <td className="py-2 pl-12 pr-4 text-zinc-400">
                                <div className="flex items-center gap-2">
                                  <span className="text-zinc-600">↳</span>
                                  <span className="truncate max-w-xs font-mono text-zinc-300">
                                    {child.name}
                                  </span>
                                  <span className="text-[10px] text-zinc-500 truncate max-w-sm">
                                    {child.command}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2 px-3 font-mono text-zinc-500">
                                {child.pid}
                              </td>
                              <td className="py-2 px-3 font-mono font-medium text-zinc-300">
                                {formatBytes(child.rssBytes)}
                              </td>
                              <td className="py-2 px-3 font-mono text-zinc-400">
                                {child.cpuPercentage}%
                              </td>
                              <td className="py-2 px-3 text-zinc-500">
                                {child.user}
                              </td>
                              <td className="py-2 px-4 text-right">
                                <button
                                  onClick={() => setTargetKillProc({ proc: child, isGroup: false })}
                                  className="px-1.5 py-0.5 bg-zinc-800/80 hover:bg-rose-900/30 text-zinc-400 hover:text-rose-300 rounded border border-zinc-700/40 text-[10px] transition"
                                >
                                  Закрыть
                                </button>
                              </td>
                            </tr>
                          ))}
                      </React.Fragment>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Kill Process Confirmation Modal */}
      {targetKillProc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-zinc-900 border border-zinc-700/80 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-rose-500/10 text-rose-400 rounded-xl border border-rose-500/20">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">
                  {targetKillProc.isGroup ? 'Завершить группу процессов?' : 'Завершить процесс?'}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  PID: {targetKillProc.proc.pid} • {targetKillProc.proc.name}
                </p>
              </div>
            </div>

            <p className="text-sm text-zinc-300 leading-relaxed">
              Вы собираетесь принудительно завершить{' '}
              {targetKillProc.isGroup
                ? `все ${targetKillProc.proc.childProcessCount || 1} процессов приложения ${targetKillProc.proc.name}`
                : `процесс ${targetKillProc.proc.name}`}{' '}
              и освободить{' '}
              <strong className="text-emerald-400">
                {formatBytes(targetKillProc.proc.totalGroupRssBytes || targetKillProc.proc.rssBytes)}
              </strong>{' '}
              памяти. Несохраненные данные в этой программе могут быть потеряны.
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setTargetKillProc(null)}
                disabled={isKilling}
                className="px-4 py-2 text-sm font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-xl transition"
              >
                Отмена
              </button>
              <button
                onClick={handleConfirmKill}
                disabled={isKilling}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-500 rounded-xl shadow-lg shadow-rose-600/20 transition disabled:opacity-50"
              >
                <XCircle className="w-4 h-4" />
                <span>{isKilling ? 'Завершение...' : 'Завершить процесс'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
