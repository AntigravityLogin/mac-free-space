import React, { useState, useEffect } from 'react'
import { Search, ExternalLink, Trash2, RefreshCw, CheckCircle2, AppWindow } from 'lucide-react'
import { AppInfo } from '../../types'
import { formatBytes, formatDate } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const ApplicationsView: React.FC = () => {
  const [apps, setApps] = useState<AppInfo[]>([])
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set())
  const [searchTerm, setSearchTerm] = useState('')
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const scan = async () => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.scanApplications()
        setApps(data)
        setSelectedPaths(new Set())
      }
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    scan()
  }, [])

  const toggleSelect = (appPath: string) => {
    const next = new Set(selectedPaths)
    if (next.has(appPath)) {
      next.delete(appPath)
    } else {
      next.add(appPath)
    }
    setSelectedPaths(next)
  }

  const filteredApps = apps.filter((a) =>
    a.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (a.bundleId && a.bundleId.toLowerCase().includes(searchTerm.toLowerCase()))
  )

  const totalInstalledBytes = apps.reduce((acc, curr) => acc + curr.sizeBytes, 0)
  const selectedApps = apps.filter((a) => selectedPaths.has(a.path))
  const totalSelectedBytes = selectedApps.reduce((acc, curr) => acc + curr.sizeBytes, 0)

  const handleDeleteConfirm = async () => {
    setDeleting(true)
    try {
      const paths = Array.from(selectedPaths)
      const res = await window.electronAPI.cleanItems(paths, false)
      setSuccessMessage(`Программы успешно перемещены в корзину (освобождено ${formatBytes(res.freedBytes)})!`)
      setShowConfirm(false)
      await scan()
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Установленные программы</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Список всех приложений в `/Applications` с точным расчетом занимаемого места
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={scan}
            disabled={loading || deleting}
            className="px-3.5 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 transition flex items-center gap-2 text-xs font-medium border border-zinc-700/60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Обновить</span>
          </button>
          <button
            onClick={() => setShowConfirm(true)}
            disabled={selectedPaths.size === 0 || loading || deleting}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-rose-600/20"
          >
            <Trash2 className="w-4 h-4" />
            <span>Удалить выбранные ({formatBytes(totalSelectedBytes)})</span>
          </button>
        </div>
      </div>

      {/* Stats and Search bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">Всего программ: <strong className="text-white">{apps.length}</strong></span>
          <span className="text-zinc-600">•</span>
          <span className="text-xs text-zinc-400">Общий объём: <strong className="text-emerald-400">{formatBytes(totalInstalledBytes)}</strong></span>
        </div>

        <div className="relative min-w-[260px]">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Поиск программы..."
            className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Applications List */}
      <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-zinc-400 space-y-3">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-400" />
            <p className="text-sm">Сканирование /Applications и подсчет точного размера...</p>
          </div>
        ) : filteredApps.length === 0 ? (
          <div className="p-12 text-center text-zinc-400">
            <AppWindow className="w-8 h-8 mx-auto text-zinc-600 mb-2" />
            <p className="text-base font-semibold text-white">Программы не найдены</p>
            <p className="text-xs text-zinc-400 mt-1">Попробуйте изменить поисковый запрос.</p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60 max-h-[480px] overflow-y-auto">
            {filteredApps.map((app) => {
              const isSelected = selectedPaths.has(app.path)
              return (
                <div
                  key={app.path}
                  className={`p-3.5 flex items-center justify-between text-xs hover:bg-zinc-800/40 transition ${
                    isSelected ? 'bg-blue-600/10' : ''
                  }`}
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0 pr-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(app.path)}
                      className="w-4 h-4 rounded text-blue-500 bg-zinc-800 border-zinc-700 cursor-pointer"
                    />

                    {app.icon ? (
                      <img src={app.icon} alt={app.name} className="w-9 h-9 rounded-lg object-contain flex-shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-zinc-800 flex items-center justify-center text-zinc-400 flex-shrink-0">
                        <AppWindow className="w-5 h-5" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate">{app.name}</span>
                        {app.version && (
                          <span className="text-[10px] bg-zinc-800 text-zinc-400 px-1.5 py-0.5 rounded font-mono">
                            v{app.version}
                          </span>
                        )}
                      </div>
                      <p className="text-zinc-500 font-mono text-[10px] truncate max-w-md mt-0.5">{app.path}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 flex-shrink-0">
                    <span className="text-zinc-400">{formatDate(app.lastModified)}</span>
                    <span className="text-sm font-bold text-white font-mono min-w-[80px] text-right">
                      {formatBytes(app.sizeBytes)}
                    </span>
                    <button
                      title="Показать в Finder"
                      onClick={() => window.electronAPI.revealInFinder(app.path)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-700/60 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={showConfirm}
        title="Удаление приложений"
        description="Выбранные приложения будут перемещены в Корзину macOS. Вы сможете восстановить их из Корзины или удалить окончательно."
        totalBytes={totalSelectedBytes}
        itemCount={selectedApps.length}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={deleting}
      />
    </div>
  )
}
