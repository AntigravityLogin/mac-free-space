import React, { useState, useEffect, useRef, useMemo } from 'react'
import {
  Terminal,
  Search,
  Trash2,
  Copy,
  Check,
  Download,
  Filter,
  ArrowDown,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  ChevronDown,
  ChevronRight,
  RefreshCw
} from 'lucide-react'
import { LogEntry, LogCategory } from '../../types'

const CATEGORY_LABELS: Record<LogCategory, string> = {
  system: 'Система',
  disk: 'Диск & APFS',
  cleaner: 'Очистка',
  apps: 'Программы',
  photos: 'Похожие фото',
  downloads: 'Загрузки',
  browsers: 'Браузеры',
  messengers: 'Мессенджеры',
  dev: 'Разработчик',
  dns: 'DNS',
  timemachine: 'Time Machine',
  startup: 'Автозагрузка',
  whitelist: 'Белый список',
  duplicates: 'Дубликаты',
  largefiles: 'Большие файлы',
  mobilesync: 'iOS Бэкапы',
  orphaned: 'Остатки программ',
  ui: 'Интерфейс',
  memory: 'Память (RAM)',
  cache: 'Кэш',
  notification: 'Уведомления',
  uninstaller: 'Uninstaller'
}

export const LogView: React.FC = () => {
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [selectedLevel, setSelectedLevel] = useState<string>('all')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [autoScroll, setAutoScroll] = useState<boolean>(true)
  const [copied, setCopied] = useState<boolean>(false)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [showAllLogs, setShowAllLogs] = useState(false)
  const RENDER_LIMIT = 500

  const logContainerRef = useRef<HTMLDivElement>(null)

  // Fetch initial logs and listen for incoming logs
  useEffect(() => {
    let unsubscribe: (() => void) | undefined

    const loadLogs = async () => {
      setLoading(true)
      try {
        if (window.electronAPI?.getLogs) {
          const initial = await window.electronAPI.getLogs()
          setLogs(initial || [])
        }
      } catch (err) {
        window.electronAPI?.log?.('error', 'ui', 'Failed to load logs:' + ': ' + String(err))
      } finally {
        setLoading(false)
      }
    }

    loadLogs()

    if (window.electronAPI?.onLogEntry) {
      unsubscribe = window.electronAPI.onLogEntry((entry: LogEntry) => {
        // Mirror the main-process ring buffer so renderer state cannot
        // grow unbounded during a long session.
        setLogs((prev) => [...prev, entry].slice(-5000))
      })
    }

    return () => {
      if (unsubscribe) unsubscribe()
    }
  }, [])

  // Auto-scroll to bottom when logs update
  useEffect(() => {
    if (autoScroll && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight
    }
  }, [logs, autoScroll])

  const handleClearLogs = async () => {
    try {
      if (window.electronAPI?.clearLogs) {
        await window.electronAPI.clearLogs()
        setLogs([])
        setExpandedIds(new Set())
      }
    } catch (err) {
      window.electronAPI?.log?.('error', 'ui', 'Failed to clear logs:' + ': ' + String(err))
    }
  }

  const handleRefresh = async () => {
    try {
      if (window.electronAPI?.getLogs) {
        const fresh = await window.electronAPI.getLogs()
        setLogs(fresh || [])
      }
    } catch (err) {
      window.electronAPI?.log?.('error', 'ui', 'Failed to refresh logs:' + ': ' + String(err))
    }
  }

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Filtered logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (selectedLevel !== 'all' && log.level !== selectedLevel) return false
      if (selectedCategory !== 'all' && log.category !== selectedCategory) return false

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase()
        const matchMessage = log.message.toLowerCase().includes(query)
        const matchCategory = (CATEGORY_LABELS[log.category] || log.category).toLowerCase().includes(query)
        const matchDetails = log.details ? JSON.stringify(log.details).toLowerCase().includes(query) : false
        return matchMessage || matchCategory || matchDetails
      }

      return true
    })
  }, [logs, selectedLevel, selectedCategory, searchQuery])

  // Summary counts
  const counts = useMemo(() => {
    let info = 0
    let success = 0
    let warn = 0
    let error = 0
    for (const l of logs) {
      if (l.level === 'info') info++
      else if (l.level === 'success') success++
      else if (l.level === 'warn') warn++
      else if (l.level === 'error') error++
    }
    return { total: logs.length, info, success, warn, error }
  }, [logs])

  const handleCopyLogs = () => {
    const text = filteredLogs
      .map((l) => {
        const date = new Date(l.timestamp).toISOString()
        const cat = CATEGORY_LABELS[l.category] || l.category
        const details = l.details ? ` | Details: ${JSON.stringify(l.details)}` : ''
        return `[${date}] [${l.level.toUpperCase()}] [${cat}] ${l.message}${details}`
      })
      .join('\n')

    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleExportLogs = () => {
    const text = filteredLogs
      .map((l) => {
        const date = new Date(l.timestamp).toISOString()
        const cat = CATEGORY_LABELS[l.category] || l.category
        const details = l.details ? `\n  Details: ${JSON.stringify(l.details, null, 2)}` : ''
        return `[${date}] [${l.level.toUpperCase()}] [${cat}] ${l.message}${details}`
      })
      .join('\n')

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `macfreespace-log-${new Date().toISOString().slice(0, 10)}.log`
    a.click()
    URL.revokeObjectURL(url)
  }

  const formatTimestamp = (timestamp: number) => {
    const d = new Date(timestamp)
    const pad = (n: number, z = 2) => String(n).padStart(z, '0')
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
  }

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6 animate-fadeIn pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 shadow-lg shadow-blue-500/10">
              <Terminal className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
                Журнал событий
                <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700">
                  Live Log
                </span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Хронологический аудит всех системных операций, сканирований диска и очисток
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleRefresh}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 text-xs font-medium border border-zinc-700/60 transition-colors shadow-sm"
            title="Обновить список логов"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Обновить</span>
          </button>
          <button
            onClick={handleCopyLogs}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 text-xs font-medium border border-zinc-700/60 transition-colors shadow-sm"
            title="Скопировать журнал в буфер обмена"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Скопировано!' : 'Копировать'}</span>
          </button>
          <button
            onClick={handleExportLogs}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 text-xs font-medium border border-zinc-700/60 transition-colors shadow-sm"
            title="Экспорт в текстовый файл .log"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Экспорт</span>
          </button>
          <button
            onClick={handleClearLogs}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-medium border border-red-500/20 transition-colors shadow-sm"
            title="Очистить историю событий"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Очистить</span>
          </button>
        </div>
      </div>

      {/* Stats Counter Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div
          onClick={() => setSelectedLevel('all')}
          className={`p-3 rounded-xl border transition-all cursor-pointer ${
            selectedLevel === 'all'
              ? 'bg-zinc-800/90 border-zinc-600 shadow-md'
              : 'bg-zinc-900/50 border-zinc-800/80 hover:bg-zinc-800/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-400">Всего событий</span>
            <Terminal className="w-3.5 h-3.5 text-zinc-400" />
          </div>
          <p className="text-lg font-bold text-white mt-1 font-mono">{counts.total}</p>
        </div>

        <div
          onClick={() => setSelectedLevel('info')}
          className={`p-3 rounded-xl border transition-all cursor-pointer ${
            selectedLevel === 'info'
              ? 'bg-blue-950/40 border-blue-500/50 shadow-md'
              : 'bg-zinc-900/50 border-zinc-800/80 hover:bg-zinc-800/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-blue-400">Инфо</span>
            <Info className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <p className="text-lg font-bold text-blue-400 mt-1 font-mono">{counts.info}</p>
        </div>

        <div
          onClick={() => setSelectedLevel('success')}
          className={`p-3 rounded-xl border transition-all cursor-pointer ${
            selectedLevel === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/50 shadow-md'
              : 'bg-zinc-900/50 border-zinc-800/80 hover:bg-zinc-800/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-emerald-400">Успех</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <p className="text-lg font-bold text-emerald-400 mt-1 font-mono">{counts.success}</p>
        </div>

        <div
          onClick={() => setSelectedLevel('warn')}
          className={`p-3 rounded-xl border transition-all cursor-pointer ${
            selectedLevel === 'warn'
              ? 'bg-amber-950/40 border-amber-500/50 shadow-md'
              : 'bg-zinc-900/50 border-zinc-800/80 hover:bg-zinc-800/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-amber-400">Предупреждения</span>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <p className="text-lg font-bold text-amber-400 mt-1 font-mono">{counts.warn}</p>
        </div>

        <div
          onClick={() => setSelectedLevel('error')}
          className={`p-3 rounded-xl border transition-all cursor-pointer ${
            selectedLevel === 'error'
              ? 'bg-rose-950/40 border-rose-500/50 shadow-md'
              : 'bg-zinc-900/50 border-zinc-800/80 hover:bg-zinc-800/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-rose-400">Ошибки</span>
            <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <p className="text-lg font-bold text-rose-400 mt-1 font-mono">{counts.error}</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-zinc-900/60 p-3 rounded-xl border border-zinc-800/80 backdrop-blur-md">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Поиск по тексту сообщения или параметрам..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-1.5 rounded-lg bg-zinc-950/60 border border-zinc-800 text-zinc-200 text-xs placeholder-zinc-500 focus:outline-none focus:border-blue-500/60 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 text-xs px-1"
            >
              ✕
            </button>
          )}
        </div>

        {/* Category Dropdown */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-zinc-950/60 px-3 py-1.5 rounded-lg border border-zinc-800 text-xs text-zinc-300">
            <Filter className="w-3.5 h-3.5 text-zinc-500" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent text-zinc-200 focus:outline-none cursor-pointer text-xs"
            >
              <option value="all">Все модули ({logs.length})</option>
              {Object.entries(CATEGORY_LABELS).map(([catKey, catLabel]) => {
                const count = logs.filter((l) => l.category === catKey).length
                if (count === 0 && selectedCategory !== catKey) return null
                return (
                  <option key={catKey} value={catKey}>
                    {catLabel} ({count})
                  </option>
                )
              })}
            </select>
          </div>

          {/* Auto scroll toggle */}
          <button
            onClick={() => setAutoScroll(!autoScroll)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              autoScroll
                ? 'bg-blue-600/20 border-blue-500/40 text-blue-400'
                : 'bg-zinc-800/60 border-zinc-700/60 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Автопрокрутка к новым записям"
          >
            <ArrowDown className={`w-3.5 h-3.5 ${autoScroll ? 'animate-bounce' : ''}`} />
            <span>Авто-скролл</span>
          </button>
        </div>
      </div>

      {/* Log Console Container */}
      <div className="bg-zinc-950/90 rounded-2xl border border-zinc-800/80 shadow-2xl overflow-hidden backdrop-blur-xl flex flex-col h-[520px]">
        {/* Terminal Titlebar */}
        <div className="px-4 py-2.5 bg-zinc-900/90 border-b border-zinc-800/80 flex items-center justify-between select-none">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
            </div>
            <span className="text-xs font-mono text-zinc-400 ml-2">MacFreeSpace System Logger & Audit</span>
          </div>
          <div className="text-[11px] font-mono text-zinc-500">
            Показано {filteredLogs.length} из {logs.length} записей
          </div>
        </div>

        {/* Terminal Logs Content */}
        <div
          ref={logContainerRef}
          className="flex-1 overflow-y-auto p-3 space-y-1.5 font-mono text-xs text-zinc-300 selection:bg-blue-500/30 selection:text-white"
        >
          {filteredLogs.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-zinc-500 space-y-2 select-none py-16">
              <Terminal className="w-10 h-10 stroke-1 text-zinc-600 mb-1" />
              <p className="text-sm font-medium text-zinc-400">Нет записей в журнале</p>
              <p className="text-xs text-zinc-500 max-w-sm text-center">
                {logs.length === 0
                  ? 'Все действия программы (сканирования, очистки, настройки) будут автоматически записываться сюда.'
                  : 'По заданным фильтрам событий не найдено. Попробуйте сбросить поиск или уровень фильтрации.'}
              </p>
            </div>
          ) : (
            <>
              {!showAllLogs && filteredLogs.length > RENDER_LIMIT && (
                <button
                  onClick={() => setShowAllLogs(true)}
                  className="w-full py-2 text-[11px] text-zinc-400 hover:text-zinc-200 bg-zinc-900/60 border border-zinc-800 rounded-lg transition"
                >
                  Показано последние {RENDER_LIMIT} из {filteredLogs.length} — показать все
                </button>
              )}
              {(showAllLogs ? filteredLogs : filteredLogs.slice(-RENDER_LIMIT)).map((log) => {
              const isExpanded = expandedIds.has(log.id)
              const hasDetails = log.details !== undefined && log.details !== null

              let levelColor = 'text-blue-400 bg-blue-500/10 border-blue-500/20'
              let levelBadge = 'INFO'
              if (log.level === 'success') {
                levelColor = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                levelBadge = 'SUCCESS'
              } else if (log.level === 'warn') {
                levelColor = 'text-amber-400 bg-amber-500/10 border-amber-500/20'
                levelBadge = 'WARN'
              } else if (log.level === 'error') {
                levelColor = 'text-rose-400 bg-rose-500/10 border-rose-500/20'
                levelBadge = 'ERROR'
              }

              return (
                <div
                  key={log.id}
                  className="group px-2.5 py-1.5 rounded-lg hover:bg-zinc-900/70 border border-transparent hover:border-zinc-800/80 transition-all flex flex-col gap-1"
                >
                  <div className="flex items-start gap-2.5">
                    {/* Timestamp */}
                    <span className="text-zinc-500 text-[11px] whitespace-nowrap select-none pt-0.5">
                      {formatTimestamp(log.timestamp)}
                    </span>

                    {/* Level Pill */}
                    <span
                      className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded border whitespace-nowrap select-none ${levelColor}`}
                    >
                      {levelBadge}
                    </span>

                    {/* Category */}
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-zinc-800/80 text-zinc-400 border border-zinc-700/50 whitespace-nowrap select-none">
                      {CATEGORY_LABELS[log.category] || log.category}
                    </span>

                    {/* Message */}
                    <span className="text-zinc-200 break-words flex-1 leading-relaxed">{log.message}</span>

                    {/* Details button */}
                    {hasDetails && (
                      <button
                        onClick={() => toggleExpand(log.id)}
                        className="text-zinc-400 hover:text-white flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-zinc-800/40 hover:bg-zinc-800 transition-colors whitespace-nowrap select-none ml-1"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronDown className="w-3 h-3 text-zinc-400" />
                            <span>Скрыть</span>
                          </>
                        ) : (
                          <>
                            <ChevronRight className="w-3 h-3 text-zinc-400" />
                            <span>Детали</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Expandable JSON Details */}
                  {hasDetails && isExpanded && (
                    <div className="mt-1.5 ml-14 p-2.5 rounded-lg bg-black/60 border border-zinc-800 text-[11px] overflow-x-auto">
                      <div className="flex items-center justify-between text-zinc-500 mb-1 border-b border-zinc-800/60 pb-1">
                        <span>Структурированные метаданные события:</span>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(JSON.stringify(log.details, null, 2))
                          }}
                          className="hover:text-zinc-300 text-[10px] flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" />
                          Копировать JSON
                        </button>
                      </div>
                      <pre className="text-emerald-400/90 whitespace-pre-wrap break-all">
                        {typeof log.details === 'object'
                          ? JSON.stringify(log.details, null, 2)
                          : String(log.details)}
                      </pre>
                    </div>
                  )}
                </div>
              )
              })}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
