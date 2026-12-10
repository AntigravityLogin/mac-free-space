import React, { useState, useEffect } from 'react'
import { Ghost, Search, ExternalLink, Trash2, RefreshCw, CheckCircle2, FolderX, ShieldAlert, ShieldCheck, ChevronDown, ChevronRight } from 'lucide-react'
import { OrphanedItem } from '../../types'
import { formatBytes, formatDate } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const OrphanedCleanView: React.FC = () => {
  const [items, setItems] = useState<OrphanedItem[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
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
        const data = await window.electronAPI.scanOrphanedItems()
        setItems(data)
        // Select all by default
        setSelectedIds(new Set(data.map((i: OrphanedItem) => i.id)))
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

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedIds(next)
  }

  const toggleExpand = (id: string) => {
    const next = new Set(expandedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setExpandedIds(next)
  }

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredItems.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredItems.map(i => i.id)))
    }
  }

  const handleWhitelistItem = async (item: OrphanedItem) => {
    try {
      for (const p of item.paths) {
        await window.electronAPI.addToWhitelist(p.path)
      }
      setItems((prev) => prev.filter((i) => i.id !== item.id))
      setSelectedIds((prev) => {
        const next = new Set(prev)
        next.delete(item.id)
        return next
      })
      setSuccessMessage(`"${item.name}" добавлен в белый список и защищён от очистки.`)
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    }
  }

  const filteredItems = items.filter(
    (i) =>
      i.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      i.originalAppName.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const selectedItemsList = items.filter(i => selectedIds.has(i.id))
  const totalSelectedBytes = selectedItemsList.reduce((acc, curr) => acc + curr.totalSizeBytes, 0)
  const totalOrphanedBytes = items.reduce((acc, curr) => acc + curr.totalSizeBytes, 0)

  const handleDeleteConfirm = async () => {
    setDeleting(true)
    try {
      const allPathsToDelete: string[] = []
      for (const it of selectedItemsList) {
        for (const p of it.paths) {
          allPathsToDelete.push(p.path)
        }
      }
      const res = await window.electronAPI.cleanItems(allPathsToDelete, false)
      setSuccessMessage(`Успешно очищено ${formatBytes(res.freedBytes)} остаточных файлов!`)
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
          <div className="flex items-center gap-2.5">
            <Ghost className="w-6 h-6 text-purple-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">Остатки удалённых программ</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Поиск и удаление «осиротевших» кэшей, контейнеров и настроек от уже удалённого ПО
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
            disabled={selectedIds.size === 0 || loading || deleting}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-purple-600/20"
          >
            <Trash2 className="w-4 h-4" />
            <span>Очистить остатки ({formatBytes(totalSelectedBytes)})</span>
          </button>
        </div>
      </div>

      {/* Info bar */}
      <div className="p-4 bg-purple-950/20 border border-purple-800/40 rounded-2xl flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-purple-400 flex-shrink-0 mt-0.5" />
        <div className="text-xs text-zinc-300 space-y-1">
          <p className="font-semibold text-purple-200">Безопасная очистка системных каталогов</p>
          <p className="text-zinc-400">
            Сканируются папки <code className="text-purple-300">~/Library/Application Support</code>, <code className="text-purple-300">Containers</code>, <code className="text-purple-300">Caches</code> и <code className="text-purple-300">Saved Application State</code>. Системные компоненты Apple и установленные программы защищены.
          </p>
        </div>
      </div>

      {/* Stats and Search bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
        <div className="flex items-center gap-3">
          <button
            onClick={toggleSelectAll}
            className="text-xs text-blue-400 hover:text-blue-300 font-medium"
          >
            {selectedIds.size === filteredItems.length && filteredItems.length > 0 ? 'Снять выделение' : 'Выбрать все'}
          </button>
          <span className="text-zinc-600">•</span>
          <span className="text-xs text-zinc-400">Найдено «сирот»: <strong className="text-white">{items.length}</strong></span>
          <span className="text-zinc-600">•</span>
          <span className="text-xs text-zinc-400">Общий объём: <strong className="text-purple-400">{formatBytes(totalOrphanedBytes)}</strong></span>
        </div>

        <div className="relative min-w-[260px]">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Поиск по названию..."
            className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500"
          />
        </div>
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Items list */}
      <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-zinc-400 space-y-3">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-purple-400" />
            <p className="text-sm">Анализ файловой системы и поиск остаточных компонентов...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center text-zinc-400">
            <FolderX className="w-8 h-8 mx-auto text-zinc-600 mb-2" />
            <p className="text-base font-semibold text-white">Остаточных файлов не обнаружено</p>
            <p className="text-xs text-zinc-400 mt-1">Система чиста от забытых компонентов удалённых программ.</p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60 max-h-[480px] overflow-y-auto">
            {filteredItems.map((item) => {
              const isSelected = selectedIds.has(item.id)
              const isExpanded = expandedIds.has(item.id)

              return (
                <div key={item.id} className="transition">
                  <div
                    className={`p-3.5 flex items-center justify-between text-xs hover:bg-zinc-800/40 cursor-pointer ${
                      isSelected ? 'bg-purple-950/20' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3.5 flex-1 min-w-0 pr-4">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(item.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="w-4 h-4 rounded text-purple-600 bg-zinc-800 border-zinc-700 cursor-pointer"
                      />

                      <button
                        onClick={() => toggleExpand(item.id)}
                        className="p-1 text-zinc-400 hover:text-white"
                      >
                        {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </button>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white truncate">{item.name}</span>
                          <span className="text-[10px] bg-zinc-800 text-zinc-400 px-1.5 py-0.5 rounded font-mono">
                            {item.paths.length} {item.paths.length === 1 ? 'папка' : 'папок'}
                          </span>
                        </div>
                        <p className="text-zinc-500 text-[11px] truncate max-w-md mt-0.5">{item.description}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-6 flex-shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleWhitelistItem(item)
                        }}
                        className="p-1.5 rounded-lg text-emerald-400 hover:text-emerald-200 hover:bg-emerald-500/10 transition"
                        title="Защитить: добавить все пути в белый список"
                        aria-label={`Защитить ${item.name}`}
                      >
                        <ShieldCheck className="w-4 h-4" />
                      </button>
                      <span className="text-zinc-400">{formatDate(item.lastModified)}</span>
                      <span className="text-sm font-bold text-white font-mono min-w-[80px] text-right">
                        {formatBytes(item.totalSizeBytes)}
                      </span>
                    </div>
                  </div>

                  {/* Expanded subpaths */}
                  {isExpanded && (
                    <div className="bg-zinc-950/60 px-12 py-2.5 border-t border-zinc-800/40 space-y-1.5">
                      {item.paths.map((p, idx) => (
                        <div key={idx} className="flex items-center justify-between text-[11px] text-zinc-400 hover:text-zinc-200">
                          <div className="flex items-center gap-2 min-w-0 pr-4">
                            <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 text-[9px] font-mono">
                              {p.type}
                            </span>
                            <span className="font-mono truncate">{p.path}</span>
                          </div>
                          <div className="flex items-center gap-3 flex-shrink-0">
                            <span className="font-mono text-zinc-300">{formatBytes(p.sizeBytes)}</span>
                            <button
                              title="Показать в Finder"
                              onClick={() => window.electronAPI.revealInFinder(p.path)}
                              className="p-1 text-zinc-400 hover:text-white"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={showConfirm}
        title="Очистка остаточных файлов"
        description="Выбранные остаточные файлы и папки будут безопасно перемещены в Корзину macOS."
        totalBytes={totalSelectedBytes}
        itemCount={selectedItemsList.length}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={deleting}
      />
    </div>
  )
}
