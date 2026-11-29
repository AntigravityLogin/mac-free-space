import React, { useState, useEffect, useCallback } from 'react'
import {
  Trash2,
  Package,
  Shield,
  AlertTriangle,
  CheckSquare,
  RefreshCw,
  Search,
  Zap,
  ChevronDown,
  ChevronUp,
  AppWindow,
  FileText,
  FolderOpen,
  HardDrive,
  Settings,
  HelpCircle,
} from 'lucide-react'
import { AppInstallInfo, UninstallPlan, UninstallResult } from '../../types'
import { formatBytes } from '../utils/format'

interface UninstallerViewProps {
  onNavigate?: (tab: string) => void
}

export const UninstallerView: React.FC<UninstallerViewProps> = () => {
  const [apps, setApps] = useState<AppInstallInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedApp, setSelectedApp] = useState<AppInstallInfo | null>(null)
  const [plan, setPlan] = useState<UninstallPlan | null>(null)
  const [uninstalling, setUninstalling] = useState(false)
  const [results, setResults] = useState<UninstallResult[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [filterSource, setFilterSource] = useState<string>('all')
  const [showProtected, setShowProtected] = useState(false)
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

  const loadApps = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (window.electronAPI?.scanInstalledAppsWithDetails) {
        const data = await window.electronAPI.scanInstalledAppsWithDetails()
        setApps(data)
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load applications')
    } finally {
      setLoading(false)
    }
  }, [])

  const handleSelectApp = async (app: AppInstallInfo) => {
    setSelectedApp(app)
    setPlan(null)
    setResults([])
    
    if (window.electronAPI?.createUninstallPlan) {
      const uninstallPlan = await window.electronAPI.createUninstallPlan(app, showProtected)
      setPlan(uninstallPlan)
    }
  }

  const handleUninstall = async () => {
    if (!plan || uninstalling) return
    setUninstalling(true)
    setResults([])
    
    try {
      if (window.electronAPI?.executeUninstall) {
        const result = await window.electronAPI.executeUninstall(plan, false)
        setResults([result])
        
        // Refresh apps list
        await loadApps()
        setSelectedApp(null)
        setPlan(null)
      }
    } catch (e: any) {
      setError(e.message || 'Uninstall failed')
    } finally {
      setUninstalling(false)
    }
  }

  const toggleExpand = (itemPath: string) => {
    setExpandedItems(prev => {
      const next = new Set(prev)
      if (next.has(itemPath)) next.delete(itemPath)
      else next.add(itemPath)
      return next
    })
  }

  const filteredApps = apps.filter(app => {
    const matchesSearch = app.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          app.bundleId.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesSource = filterSource === 'all' || app.installSource === filterSource
    return matchesSearch && matchesSource
  })

  const sources = ['all', 'app-store', 'developer-id', 'unsigned', 'pkg', 'unknown'] as const
  const sourceLabels: Record<string, string> = {
    'all': 'Все источники',
    'app-store': 'App Store',
    'developer-id': 'Developer ID',
    'unsigned': 'Без подписи',
    'pkg': 'PKG установка',
    'unknown': 'Неизвестно',
  }

  const typeLabels: Record<string, { label: string; icon: React.ReactNode }> = {
    'app-support': { label: 'Application Support', icon: <FolderOpen className="w-3.5 h-3.5" /> },
    'caches': { label: 'Кэши', icon: <HardDrive className="w-3.5 h-3.5" /> },
    'preferences': { label: 'Настройки', icon: <Settings className="w-3.5 h-3.5" /> },
    'containers': { label: 'Контейнеры (Sandbox)', icon: <AppWindow className="w-3.5 h-3.5" /> },
    'logs': { label: 'Логи', icon: <FileText className="w-3.5 h-3.5" /> },
    'saved-state': { label: 'Сохранённое состояние', icon: <FolderOpen className="w-3.5 h-3.5" /> },
    'launch-agent': { label: 'Launch Agent', icon: <Zap className="w-3.5 h-3.5" /> },
    'launch-daemon': { label: 'Launch Daemon', icon: <Zap className="w-3.5 h-3.5" /> },
    'receipt': { label: 'Квитанция установки', icon: <FileText className="w-3.5 h-3.5" /> },
    'other': { label: 'Другое', icon: <FileText className="w-3.5 h-3.5" /> },
  }

  const typeColors: Record<string, string> = {
    'app-support': 'blue',
    'caches': 'amber',
    'preferences': 'cyan',
    'containers': 'purple',
    'logs': 'gray',
    'saved-state': 'indigo',
    'launch-agent': 'rose',
    'launch-daemon': 'red',
    'receipt': 'green',
    'other': 'zinc',
  }

  useEffect(() => {
    loadApps()
  }, [loadApps])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center space-y-4">
          <RefreshCw className="w-10 h-10 text-blue-500 animate-spin mx-auto" />
          <p className="text-zinc-400">Сканирование приложений...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Uninstaller Pro</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Полное удаление приложений со всеми связанными файлами, кэшами, настройками и сервисами
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadApps}
            disabled={loading}
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium rounded-xl border border-zinc-700/60 transition flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Пересканировать</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-2xl flex items-center gap-3 text-sm">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <input
              type="text"
              placeholder="Поиск по названию или Bundle ID..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-zinc-800/80 border border-zinc-700/60 rounded-xl text-white placeholder-zinc-500 text-sm focus:outline-none focus:border-blue-500/50"
            />
          </div>
          <select
            value={filterSource}
            onChange={e => setFilterSource(e.target.value)}
            className="px-3 py-2 bg-zinc-800/80 border border-zinc-700/60 rounded-xl text-white text-sm focus:outline-none focus:border-blue-500/50 min-w-[160px]"
          >
            {sources.map(s => (
              <option key={s} value={s}>{sourceLabels[s]}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 px-3 py-2 bg-zinc-800/80 border border-zinc-700/60 rounded-xl text-zinc-300 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={showProtected}
              onChange={e => setShowProtected(e.target.checked)}
              className="w-4 h-4 accent-blue-500 rounded border-zinc-600 bg-zinc-700"
            />
            <span>Показывать защищённые системные элементы</span>
            <span title="Включить для отображения элементов системных приложений Apple" className="cursor-help">
              <HelpCircle className="w-3.5 h-3.5 text-zinc-500" />
            </span>
          </label>
        </div>

        {/* Stats Summary */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
          <div className="p-3 bg-zinc-800/50 rounded-xl border border-zinc-700/50">
            <div className="text-2xl font-bold text-white">{filteredApps.length}</div>
            <div className="text-[11px] text-zinc-400">Приложений</div>
          </div>
          <div className="p-3 bg-zinc-800/50 rounded-xl border border-zinc-700/50">
            <div className="text-2xl font-bold text-blue-400">
              {formatBytes(filteredApps.reduce((sum, a) => sum + a.appSizeBytes, 0))}
            </div>
            <div className="text-[11px] text-zinc-400">Размер .app</div>
          </div>
          <div className="p-3 bg-zinc-800/50 rounded-xl border border-zinc-700/50">
            <div className="text-2xl font-bold text-amber-400">
              {formatBytes(filteredApps.reduce((sum, a) => sum + a.associatedFiles.reduce((s, f) => s + f.sizeBytes, 0), 0))}
            </div>
            <div className="text-[11px] text-zinc-400">Связанных файлов</div>
          </div>
          <div className="p-3 bg-zinc-800/50 rounded-xl border border-zinc-700/50">
            <div className="text-2xl font-bold text-emerald-400">
              {formatBytes(filteredApps.reduce((sum, a) => sum + a.totalSizeBytes, 0))}
            </div>
            <div className="text-[11px] text-zinc-400">Всего можно очистить</div>
          </div>
        </div>
      </div>

      {/* Main Content: List + Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Apps List */}
        <div className="lg:col-span-1 space-y-4">
          <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
              <h3 className="font-semibold text-white">Приложения ({filteredApps.length})</h3>
              {results.length > 0 && (
                <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 text-xs rounded-full border border-emerald-500/20">
                  Удалено: {results.length}
                </span>
              )}
            </div>
            <div className="max-h-[600px] overflow-y-auto">
              {filteredApps.length === 0 ? (
                <div className="p-8 text-center text-zinc-500">
                  <Package className="w-12 h-12 mx-auto mb-2 opacity-30" />
                  <p>Приложения не найдены</p>
                </div>
              ) : (
                <ul className="divide-y divide-zinc-800/50">
                  {filteredApps.map(app => (
                    <li
                      key={app.bundleId}
                      onClick={() => handleSelectApp(app)}
                      className={`px-4 py-3 transition cursor-pointer ${
                        selectedApp?.bundleId === app.bundleId
                          ? 'bg-blue-500/10 border-l-2 border-blue-500'
                          : 'hover:bg-zinc-800/50'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="p-2 bg-zinc-800 rounded-xl border border-zinc-700/50 flex-shrink-0">
                          <Package className="w-5 h-5 text-zinc-300" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-white truncate">{app.name}</span>
                            {app.installSource !== 'unknown' && (
                              <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-zinc-700/50 text-zinc-300">
                                {sourceLabels[app.installSource]}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 mt-0.5 font-mono">{app.bundleId}</div>
                          <div className="flex items-center gap-3 mt-1 text-[11px]">
                            <span className="text-zinc-400">{formatBytes(app.appSizeBytes)}</span>
                            <span className="text-amber-400">+{formatBytes(app.associatedFiles.reduce((s, f) => s + f.sizeBytes, 0))}</span>
                            <span className="text-emerald-400 font-semibold">={formatBytes(app.totalSizeBytes)}</span>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Details Panel */}
        <div className="lg:col-span-2 space-y-4">
          {selectedApp && plan ? (
            <>
              {/* App Header */}
              <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4">
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-xl">
                    <Package className="w-6 h-6 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-lg font-semibold text-white">{selectedApp.name}</h3>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-sm">
                      <span className="text-zinc-400">v{selectedApp.version}</span>
                      <span className="text-zinc-500">•</span>
                      <span className="font-mono text-zinc-500">{selectedApp.bundleId}</span>
                      <span className="text-zinc-500">•</span>
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        selectedApp.installSource === 'app-store' ? 'bg-green-500/10 text-green-400' :
                        selectedApp.installSource === 'developer-id' ? 'bg-blue-500/10 text-blue-400' :
                        selectedApp.installSource === 'pkg' ? 'bg-amber-500/10 text-amber-400' :
                        selectedApp.installSource === 'unsigned' ? 'bg-rose-500/10 text-rose-400' :
                        'bg-zinc-500/10 text-zinc-400'
                      }`}>
                        {sourceLabels[selectedApp.installSource]}
                      </span>
                    </div>
                    <div className="mt-2 text-sm text-zinc-400">
                      Путь: <span className="font-mono text-zinc-300">{selectedApp.appPath}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-2xl font-bold text-emerald-400">{formatBytes(plan.totalFreedBytes)}</div>
                      <div className="text-[11px] text-zinc-500">Будет освобождено</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {plan.warnings.length > 0 && (
                <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-medium text-amber-300 mb-2">Предупреждения</h4>
                      <ul className="space-y-1 text-sm text-amber-200">
                        {plan.warnings.map((w, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="text-amber-400">•</span>
                            <span>{w}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {/* Associated Files Tree */}
              <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
                  <h4 className="font-semibold text-white">
                    Файлы для удаления ({plan.itemsToRemove.length})
                  </h4>
                  <div className="flex items-center gap-2 text-sm text-zinc-400">
                    <span>Выбрано:</span>
                    <span className="font-mono text-white">{formatBytes(plan.itemsToRemove.reduce((s, f) => s + f.sizeBytes, 0))}</span>
                  </div>
                </div>
                <div className="max-h-[400px] overflow-y-auto p-2">
                  {plan.itemsToRemove.length === 0 ? (
                    <div className="p-8 text-center text-zinc-500">
                      <Trash2 className="w-12 h-12 mx-auto mb-2 opacity-30" />
                      <p>Нет связанных файлов для удаления</p>
                    </div>
                  ) : (
                    <ul className="space-y-1">
                      {plan.itemsToRemove.map((item, index) => {
                        const typeInfo = typeLabels[item.type] || typeLabels.other
                        const color = typeColors[item.type] || 'zinc'
                        const isExpanded = expandedItems.has(item.path)
                        
                        return (
                          <li key={`${index}-${item.path}`} className="group">
                            <div className="flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-zinc-800/50 transition">
                              <button
                                onClick={() => toggleExpand(item.path)}
                                className="p-1 text-zinc-500 hover:text-white hover:bg-zinc-700/50 rounded transition flex-shrink-0"
                                aria-label={isExpanded ? 'Свернуть' : 'Развернуть'}
                              >
                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                              </button>
                              <span className={`p-1.5 rounded-lg bg-${color}-500/10 text-${color}-400 border border-${color}-500/20 flex-shrink-0`}>
                                {typeInfo.icon}
                              </span>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 text-sm">
                                  <span className="font-medium text-white truncate">{typeInfo.label}</span>
                                  <span className="text-zinc-500 truncate">{item.description.replace(`${typeInfo.label}: `, '')}</span>
                                </div>
                                <div className="text-[11px] text-zinc-500 font-mono truncate">{item.path}</div>
                              </div>
                              <div className="flex items-center gap-2 text-right">
                                <span className="font-mono text-emerald-400 text-sm">{formatBytes(item.sizeBytes)}</span>
                                {item.isProtected && (
                                  <span title="Защищённый системный элемент" className="cursor-help">
                                    <Shield className="w-3.5 h-3.5 text-rose-400" />
                                  </span>
                                )}
                              </div>
                            </div>
                            {isExpanded && (
                              <div className="ml-10 mt-1 pb-2 border-l border-zinc-700/50 pl-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-zinc-400">
                                  <div><span className="text-zinc-500">Тип: </span>{typeInfo.label}</div>
                                  <div><span className="text-zinc-500">Размер: </span>{formatBytes(item.sizeBytes)}</div>
                                  <div className="sm:col-span-2"><span className="text-zinc-500">Путь: </span><span className="font-mono">{item.path}</span></div>
                                  {item.bundleId && <div className="sm:col-span-2"><span className="text-zinc-500">Bundle ID: </span><span className="font-mono">{item.bundleId}</span></div>}
                                </div>
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3">
                <button
                  onClick={() => {
                    setSelectedApp(null)
                    setPlan(null)
                  }}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-sm font-medium border border-zinc-700/60 transition"
                >
                  Отмена
                </button>
                <button
                  onClick={handleUninstall}
                  disabled={uninstalling}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white rounded-xl text-sm font-medium transition flex items-center gap-2 shadow-md shadow-rose-600/30"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{uninstalling ? 'Удаление...' : 'Удалить приложение и файлы'}</span>
                </button>
              </div>
            </>
          ) : (
            /* Empty State */
            <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-12 text-center">
              <Trash2 className="w-16 h-16 text-zinc-700 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-zinc-300 mb-2">Выберите приложение для удаления</h3>
              <p className="text-zinc-500 max-w-md mx-auto">
                Кликните на любое приложение в списке слева, чтобы увидеть все связанные файлы, кэши, настройки и системные сервисы, которые будут удалены вместе с ним.
              </p>
              <div className="mt-8 grid grid-cols-3 gap-4 max-w-md mx-auto text-center">
                <div className="p-4 bg-zinc-800/50 rounded-xl border border-zinc-700/50">
                  <Package className="w-6 h-6 text-blue-400 mx-auto mb-2" />
                  <div className="text-xs text-zinc-400">.app бандл</div>
                </div>
                <div className="p-4 bg-zinc-800/50 rounded-xl border border-zinc-700/50">
                  <FolderOpen className="w-6 h-6 text-amber-400 mx-auto mb-2" />
                  <div className="text-xs text-zinc-400">Application Support, Caches, Preferences</div>
                </div>
                <div className="p-4 bg-zinc-800/50 rounded-xl border border-zinc-700/50">
                  <Zap className="w-6 h-6 text-rose-400 mx-auto mb-2" />
                  <div className="text-xs text-zinc-400">Launch Agents / Daemons</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Results Toast */}
      {results.length > 0 && !uninstalling && (
        <div className="fixed bottom-6 right-6 z-50 animate-slide-up">
          <div className="bg-zinc-900/95 border border-emerald-500/30 rounded-2xl p-4 shadow-2xl min-w-[320px] flex items-start gap-3">
            <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-xl">
              <CheckSquare className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <div className="font-semibold text-white">Удаление завершено</div>
              <div className="text-sm text-zinc-400 mt-0.5">
                Освобождено: <span className="font-mono text-emerald-400">{formatBytes(results.reduce((s, r) => s + r.freedBytes, 0))}</span>
                • Удалено файлов: {results.reduce((s, r) => s + r.deletedPaths.length, 0)}
                {results.some(r => r.failedPaths.length > 0) && (
                  <span className="text-rose-400 ml-2">• Ошибок: {results.reduce((s, r) => s + r.failedPaths.length, 0)}</span>
                )}
              </div>
            </div>
            <button
              onClick={() => setResults([])}
              className="text-zinc-500 hover:text-white p-1"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  )
}