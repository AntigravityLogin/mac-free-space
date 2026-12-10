import React, { useState, useEffect } from 'react'
import {
  Layers,
  FolderTree,
  FolderOpen,
  Folder,
  File,
  FileCode,
  Archive,
  Database,
  Shield,
  ShieldCheck,
  RefreshCw,
  ArrowLeft,
  ChevronRight,
  Search,
  Trash2,
  Copy,
  Check,
  Info,
  HardDrive,
  User,
  AppWindow,
  Sparkles
} from 'lucide-react'
import { DataFolderDrilldown, DataFolderItem, DataVolumeSummary } from '../../types'
import { formatBytes } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'
import { SizeTreemap } from './SizeTreemap'

const QUICK_PRESETS = [
  { id: 'data-root', label: 'Корень Data', path: '/System/Volumes/Data', icon: HardDrive },
  { id: 'users', label: 'Пользователи (/Users)', path: '/System/Volumes/Data/Users', icon: User },
  { id: 'user-home', label: 'Моя папка (~)', path: '~', icon: User },
  { id: 'user-lib', label: '~/Library', path: '~/Library', icon: FolderTree },
  { id: 'apps', label: 'Программы (/Applications)', path: '/System/Volumes/Data/Applications', icon: AppWindow },
  { id: 'lib', label: 'Системная /Library', path: '/System/Volumes/Data/Library', icon: Layers },
  { id: 'private', label: 'Служебный /private', path: '/System/Volumes/Data/private', icon: Shield },
  { id: 'opt', label: 'Пакеты /opt', path: '/System/Volumes/Data/opt', icon: Database }
]

export const DataAnalyzerView: React.FC = () => {
  const [currentPath, setCurrentPath] = useState<string>('/System/Volumes/Data')
  const [drilldown, setDrilldown] = useState<DataFolderDrilldown | null>(null)
  const [summary, setSummary] = useState<DataVolumeSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterType, setFilterType] = useState<'all' | 'folders' | 'files' | 'safe'>('all')
  const [sortBy, setSortBy] = useState<'size-desc' | 'size-asc' | 'name-asc' | 'count-desc'>('size-desc')
  const [copiedPath, setCopiedPath] = useState<string | null>(null)
  const [deletingItem, setDeletingItem] = useState<DataFolderItem | null>(null)
  const [deletingLoading, setDeletingLoading] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const loadData = async (targetPath: string) => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        // Fetch summary if not loaded
        if (!summary) {
          const sum = await window.electronAPI.getDataVolumeSummary()
          setSummary(sum)
        }
        const res = await window.electronAPI.scanDataFolder(targetPath)
        setDrilldown(res)
        setCurrentPath(res.currentPath)
      }
    } catch (err) {
      window.electronAPI?.log?.('error', 'ui', 'Ошибка анализа Data:' + ': ' + String(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData(currentPath)
  }, [])

  const handleNavigate = (path: string) => {
    loadData(path)
  }

  const handleGoUp = () => {
    if (drilldown?.parentPath) {
      loadData(drilldown.parentPath)
    }
  }

  const handleCopyPath = (p: string) => {
    navigator.clipboard.writeText(p)
    setCopiedPath(p)
    setTimeout(() => setCopiedPath(null), 2000)
  }

  const handleDeleteItem = async () => {
    if (!deletingItem) return
    setDeletingLoading(true)
    try {
      const res = await window.electronAPI.cleanItems([deletingItem.path], false)
      setSuccessMessage(`Элемент "${deletingItem.name}" (${formatBytes(res.freedBytes)}) перемещен в Корзину!`)
      setDeletingItem(null)
      await loadData(currentPath)
    } catch (e: any) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setDeletingLoading(false)
    }
  }

  const getItemIcon = (item: DataFolderItem) => {
    if (item.category === 'system' || item.riskLevel === 'protected') {
      return <Shield className="w-4 h-4 text-rose-400" />
    }
    if (item.category === 'database') {
      return <Database className="w-4 h-4 text-purple-400" />
    }
    if (item.category === 'apps') {
      return <AppWindow className="w-4 h-4 text-sky-400" />
    }
    if (item.category === 'users') {
      return <User className="w-4 h-4 text-emerald-400" />
    }
    if (item.category === 'cache') {
      return <Sparkles className="w-4 h-4 text-amber-400" />
    }
    if (item.isDirectory) {
      return <Folder className="w-4 h-4 text-blue-400" />
    }
    const ext = item.name.split('.').pop()?.toLowerCase()
    if (['dmg', 'pkg', 'zip', 'tar', 'gz', 'iso'].includes(ext || '')) {
      return <Archive className="w-4 h-4 text-amber-400" />
    }
    if (['js', 'ts', 'py', 'json', 'c', 'cpp', 'rs', 'go'].includes(ext || '')) {
      return <FileCode className="w-4 h-4 text-cyan-400" />
    }
    return <File className="w-4 h-4 text-zinc-400" />
  }

  // Filter & Sort
  const filteredItems = (drilldown?.items || []).filter((item) => {
    if (searchQuery.trim() !== '') {
      if (!item.name.toLowerCase().includes(searchQuery.toLowerCase()) && !item.path.toLowerCase().includes(searchQuery.toLowerCase())) {
        return false
      }
    }
    if (filterType === 'folders') return item.isDirectory
    if (filterType === 'files') return !item.isDirectory
    if (filterType === 'safe') return item.canClean || item.riskLevel === 'safe'
    return true
  })

  filteredItems.sort((a, b) => {
    if (sortBy === 'size-desc') return b.sizeBytes - a.sizeBytes
    if (sortBy === 'size-asc') return a.sizeBytes - b.sizeBytes
    if (sortBy === 'name-asc') return a.name.localeCompare(b.name)
    if (sortBy === 'count-desc') return (b.itemCount || 0) - (a.itemCount || 0)
    return 0
  })

  // Colors for top distribution bar
  const barColors = [
    'bg-blue-500',
    'bg-indigo-500',
    'bg-purple-500',
    'bg-pink-500',
    'bg-amber-500',
    'bg-emerald-500',
    'bg-teal-500',
    'bg-sky-500'
  ]

  const topItemsForBar = (drilldown?.items || []).slice(0, 6)
  const otherItemsSize = (drilldown?.items || []).slice(6).reduce((acc, it) => acc + it.sizeBytes, 0)

  return (
    <div className="p-8 space-y-6 max-w-6xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-blue-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">Детальный разбор тома Data</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Иерархический анализ структуры <code className="text-zinc-300 font-mono text-xs bg-zinc-800/80 px-1.5 py-0.5 rounded">/System/Volumes/Data</code>, где хранятся все ваши файлы, программы и скрытые базы macOS
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadData(currentPath)}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 transition flex items-center gap-2 text-xs font-medium border border-zinc-700/60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Пересканировать</span>
          </button>
        </div>
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm animate-fade-in">
          <ShieldCheck className="w-5 h-5 flex-shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Объем тома Data</span>
            <HardDrive className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-xl font-black text-white font-mono">
            {formatBytes(summary?.totalDataVolumeBytes || 0)}
          </div>
          <div className="text-[10px] text-zinc-500">APFS Data Volume</div>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Размер текущей папки</span>
            <FolderTree className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-xl font-black text-indigo-300 font-mono">
            {formatBytes(drilldown?.totalSizeBytes || 0)}
          </div>
          <div className="text-[10px] text-zinc-500">
            {drilldown?.itemCount || 0} элементов внутри
          </div>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Свободно на диске</span>
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-black text-emerald-400 font-mono">
            {formatBytes(summary?.freeBytes || 0)}
          </div>
          <div className="text-[10px] text-zinc-500">Доступно для записи</div>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-zinc-400 text-xs">
            <span>Архитектура APFS</span>
            <ShieldCheck className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-sm font-bold text-white mt-1">
            Firmlinks & Роли
          </div>
          <div className="text-[10px] text-zinc-500">Разделение Системы и Данных</div>
        </div>
      </div>

      {/* Quick Access Preset Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        <span className="text-xs text-zinc-400 font-medium mr-1.5 flex-shrink-0">Быстрый переход:</span>
        {QUICK_PRESETS.map((preset) => {
          const Icon = preset.icon
          const isActive = currentPath === preset.path || (preset.path === '/System/Volumes/Data' && currentPath === '/System/Volumes/Data')
          return (
            <button
              key={preset.id}
              onClick={() => handleNavigate(preset.path)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1.5 flex-shrink-0 border ${
                isActive
                  ? 'bg-blue-600/30 text-blue-300 border-blue-500/40 shadow-sm'
                  : 'bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border-zinc-800/80'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{preset.label}</span>
            </button>
          )
        })}
      </div>

      {/* Breadcrumbs Navigation Bar */}
      <div className="bg-zinc-900/90 border border-zinc-800/90 rounded-2xl p-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap text-xs">
          {drilldown?.parentPath && (
            <button
              onClick={handleGoUp}
              title="На уровень выше"
              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition flex items-center gap-1 font-medium mr-1 border border-zinc-700/60"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Назад</span>
            </button>
          )}

          <span className="text-zinc-500">Путь:</span>

          {drilldown?.breadcrumbs.map((crumb, idx) => {
            const isLast = idx === (drilldown?.breadcrumbs.length || 0) - 1
            return (
              <React.Fragment key={crumb.path}>
                {idx > 0 && <ChevronRight className="w-3 h-3 text-zinc-600 flex-shrink-0" />}
                <button
                  onClick={() => handleNavigate(crumb.path)}
                  className={`px-2 py-0.5 rounded-md font-mono transition ${
                    isLast
                      ? 'bg-blue-500/20 text-blue-300 font-semibold border border-blue-500/30'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            )
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleCopyPath(currentPath)}
            title="Скопировать путь в буфер"
            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 transition text-xs flex items-center gap-1 border border-zinc-700/60"
          >
            {copiedPath === currentPath ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copiedPath === currentPath ? 'Скопировано' : 'Копировать путь'}</span>
          </button>

          <button
            onClick={() => window.electronAPI.revealInFinder(currentPath)}
            title="Открыть текущую папку в Finder"
            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 transition text-xs flex items-center gap-1 border border-zinc-700/60"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">В Finder</span>
          </button>
        </div>
      </div>

      {/* Visual Proportional Bar */}
      {drilldown && drilldown.totalSizeBytes > 0 && (
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-zinc-300">Распределение места в текущей папке:</span>
            <span className="text-zinc-500 font-mono">Всего {formatBytes(drilldown.totalSizeBytes)}</span>
          </div>

          <div className="w-full h-3 bg-zinc-800 rounded-full overflow-hidden flex p-0.5 border border-zinc-700/50">
            {topItemsForBar.map((item, idx) => {
              const pct = item.percentageOfTotal || 0
              if (pct < 1) return null
              return (
                <div
                  key={item.id}
                  title={`${item.name}: ${formatBytes(item.sizeBytes)} (${pct}%)`}
                  style={{ width: `${Math.max(1, pct)}%` }}
                  className={`h-full ${barColors[idx % barColors.length]} transition-all duration-300`}
                />
              )
            })}
            {otherItemsSize > 0 && drilldown.totalSizeBytes > 0 && (
              <div
                title={`Прочие файлы/папки: ${formatBytes(otherItemsSize)}`}
                style={{ width: `${Math.max(1, Math.round((otherItemsSize / drilldown.totalSizeBytes) * 100))}%` }}
                className="h-full bg-zinc-600 transition-all duration-300"
              />
            )}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-zinc-400 pt-1">
            {topItemsForBar.map((item, idx) => (
              <div key={item.id} className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${barColors[idx % barColors.length]} inline-block`} />
                <span className="text-zinc-300 font-medium truncate max-w-[140px]">{item.name}</span>
                <span className="text-zinc-500 font-mono">({formatBytes(item.sizeBytes)})</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Treemap of largest entries (click a folder to drill down) */}
      {drilldown && filteredItems.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-zinc-500">Treemap крупнейших элементов — нажмите на папку, чтобы углубиться:</p>
          <SizeTreemap
            items={filteredItems.map((item) => ({
              id: item.id,
              label: item.name,
              sizeBytes: item.sizeBytes,
              isDirectory: item.isDirectory,
            }))}
            onSelect={(tm) => {
              const target = (drilldown.items || []).find((i) => i.id === tm.id)
              if (target?.isDirectory) loadData(target.path)
            }}
          />
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Поиск по имени в этой папке..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500/60"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
          {/* Filter Type Pills */}
          <div className="flex items-center bg-zinc-900 p-1 rounded-xl border border-zinc-800 text-xs">
            <button
              onClick={() => setFilterType('all')}
              className={`px-2.5 py-1 rounded-lg transition ${
                filterType === 'all' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Все
            </button>
            <button
              onClick={() => setFilterType('folders')}
              className={`px-2.5 py-1 rounded-lg transition ${
                filterType === 'folders' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Папки
            </button>
            <button
              onClick={() => setFilterType('files')}
              className={`px-2.5 py-1 rounded-lg transition ${
                filterType === 'files' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Файлы
            </button>
            <button
              onClick={() => setFilterType('safe')}
              className={`px-2.5 py-1 rounded-lg transition ${
                filterType === 'safe' ? 'bg-zinc-800 text-emerald-400 font-semibold' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Кэши
            </button>
          </div>

          {/* Sort Selector */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-300 focus:outline-none focus:border-blue-500/60"
          >
            <option value="size-desc">Размер (по убыванию)</option>
            <option value="size-asc">Размер (по возрастанию)</option>
            <option value="name-asc">По имени (А-Я)</option>
            <option value="count-desc">По числу файлов</option>
          </select>
        </div>
      </div>

      {/* Main Items Table */}
      <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden shadow-lg">
        {loading ? (
          <div className="p-16 text-center text-zinc-400 space-y-3">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-blue-400" />
            <p className="text-sm font-medium text-zinc-300">Анализ содержимого директории...</p>
            <p className="text-xs text-zinc-500 font-mono">{currentPath}</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-16 text-center text-zinc-400 space-y-2">
            <FolderOpen className="w-8 h-8 mx-auto text-zinc-600 mb-1" />
            <p className="text-base font-semibold text-white">Папка пуста или нет подходящих элементов</p>
            <p className="text-xs text-zinc-500">Попробуйте изменить фильтры или подняться выше</p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60">
            {/* Table Header */}
            <div className="px-4 py-2.5 bg-zinc-950/60 text-[11px] font-semibold text-zinc-400 flex items-center justify-between uppercase tracking-wider">
              <div className="flex-1">Имя объекта / Категория</div>
              <div className="w-32 text-right pr-6">Размер & Доля</div>
              <div className="w-48 text-right">Действия</div>
            </div>

            {/* Rows */}
            {filteredItems.map((item) => (
              <div
                key={item.id}
                onDoubleClick={() => item.isDirectory && handleNavigate(item.path)}
                className="p-3.5 px-4 flex items-center justify-between hover:bg-zinc-800/40 transition gap-4 group"
              >
                {/* Left: Icon & Info */}
                <div className="flex items-center gap-3.5 flex-1 min-w-0">
                  <div
                    onClick={() => item.isDirectory && handleNavigate(item.path)}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      item.isDirectory ? 'bg-blue-500/10 cursor-pointer hover:bg-blue-500/20' : 'bg-zinc-800'
                    }`}
                  >
                    {getItemIcon(item)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        onClick={() => item.isDirectory && handleNavigate(item.path)}
                        className={`text-sm font-semibold truncate ${
                          item.isDirectory
                            ? 'text-white hover:text-blue-400 cursor-pointer'
                            : 'text-zinc-200'
                        }`}
                      >
                        {item.name}
                      </span>

                      {item.riskLevel === 'protected' && (
                        <span className="text-[9px] bg-rose-500/10 text-rose-300 border border-rose-500/20 px-2 py-0.5 rounded font-medium">
                          Защищено Apple
                        </span>
                      )}
                      {item.category === 'database' && (
                        <span className="text-[9px] bg-purple-500/10 text-purple-300 border border-purple-500/20 px-2 py-0.5 rounded font-medium">
                          База данных
                        </span>
                      )}
                      {item.riskLevel === 'safe' && (
                        <span className="text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded font-medium">
                          Кэш / Временное
                        </span>
                      )}
                      {item.isSymlink && (
                        <span className="text-[9px] bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 px-2 py-0.5 rounded font-medium">
                          Firmlink
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-zinc-400 mt-0.5">
                      <span className="truncate max-w-md">{item.description || item.path}</span>
                      {item.isDirectory && item.subItemCount !== undefined && (
                        <span className="text-zinc-500">• {item.subItemCount} файлов</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Middle: Size & Gauge */}
                <div className="w-32 text-right pr-6 flex-shrink-0">
                  <div className="text-sm font-bold text-white font-mono">{formatBytes(item.sizeBytes)}</div>
                  <div className="flex items-center justify-end gap-1.5 mt-1">
                    <div className="w-14 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${Math.min(100, item.percentageOfTotal || 0)}%` }}
                        className="h-full bg-blue-500"
                      />
                    </div>
                    <span className="text-[10px] text-zinc-500 font-mono">{item.percentageOfTotal || 0}%</span>
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="w-48 flex items-center justify-end gap-1.5 flex-shrink-0">
                  {item.isDirectory && (
                    <button
                      onClick={() => handleNavigate(item.path)}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 text-xs font-medium border border-blue-500/30 transition flex items-center gap-1"
                    >
                      <span>Войти</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    title="Показать в Finder"
                    onClick={() => window.electronAPI.revealInFinder(item.path)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                  >
                    <FolderOpen className="w-4 h-4" />
                  </button>

                  <button
                    title="Скопировать путь"
                    onClick={() => handleCopyPath(item.path)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                  >
                    {copiedPath === item.path ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>

                  {item.canClean && item.riskLevel !== 'protected' && (
                    <button
                      title="Очистить в Корзину"
                      onClick={() => setDeletingItem(item)}
                      className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* APFS Technical Note */}
      <div className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-4 flex items-start gap-3.5 text-xs text-zinc-400">
        <Info className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold text-white">Как устроен том Data в macOS (APFS Architecture):</div>
          <p className="leading-relaxed text-zinc-300">
            Начиная с macOS Catalina и Big Sur, диск разделен на два связанных тома:
            <strong className="text-zinc-100 font-semibold"> Macintosh HD</strong> (запечатанная системная копия SSV, read-only) и
            <strong className="text-blue-300 font-semibold"> Macintosh HD - Data</strong> (том данных, где хранятся все изменения).
            Благодаря технологии <em>Firmlinks</em> системные папки (<code className="text-zinc-300 font-mono">/Users</code>, <code className="text-zinc-300 font-mono">/Applications</code>, <code className="text-zinc-300 font-mono">/Library</code>) прозрачно объединены.
            Этот модуль позволяет видеть реальный физический размер каждой папки на томе данных без иллюзий файловой системы.
          </p>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deletingItem && (
        <ConfirmModal
          isOpen={true}
          title={`Удаление элемента "${deletingItem.name}"`}
          description={`Элемент "${deletingItem.path}" (${formatBytes(deletingItem.sizeBytes)}) будет безопасно перемещен в Корзину macOS.`}
          totalBytes={deletingItem.sizeBytes}
          itemCount={1}
          onConfirm={handleDeleteItem}
          onCancel={() => setDeletingItem(null)}
          isDeleting={deletingLoading}
        />
      )}
    </div>
  )
}
