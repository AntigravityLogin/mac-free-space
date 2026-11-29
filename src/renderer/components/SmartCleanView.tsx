import React, { useState, useEffect } from 'react'
import { Sparkles, Trash2, CheckCircle2, ChevronDown, ChevronRight, Folder, RefreshCw } from 'lucide-react'
import { CleanableItem } from '../../types'
import { formatBytes } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const SmartCleanView: React.FC = () => {
  const [items, setItems] = useState<CleanableItem[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [cleanSuccessMessage, setCleanSuccessMessage] = useState<string | null>(null)

  const scan = async () => {
    setLoading(true)
    setCleanSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.scanSmartClean()
        setItems(data)
        // Select all by default
        setSelectedIds(new Set(data.map((i: CleanableItem) => i.id)))
      }
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    scan()
  }, [])

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds)
    if (next.has(id)) {
      next.delete(id)
    } else {
      next.add(id)
    }
    setSelectedIds(next)
  }

  const selectedItems = items.filter((i) => selectedIds.has(i.id))
  const totalSelectedBytes = selectedItems.reduce((acc, curr) => acc + curr.sizeBytes, 0)

  const handleCleanConfirm = async () => {
    setCleaning(true)
    try {
      const pathsToDelete: string[] = []
      selectedItems.forEach((item) => {
        if (item.subItems && item.subItems.length > 0) {
          // If subItems present, delete each sub item path
          item.subItems.forEach((sub) => pathsToDelete.push(sub.path))
        } else {
          pathsToDelete.push(item.path)
        }
      })

      const res = await window.electronAPI.cleanItems(pathsToDelete, false)
      setCleanSuccessMessage(`Успешно очищено ${formatBytes(res.freedBytes)}!`)
      setShowConfirm(false)
      await scan()
    } catch (e) {
      console.error(e)
    } finally {
      setCleaning(false)
    }
  }

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Умная очистка</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Безопасное удаление кэшей приложений, журналов и содержимого корзины
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={scan}
            disabled={loading || cleaning}
            className="px-3.5 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 transition flex items-center gap-2 text-xs font-medium border border-zinc-700/60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Пересканировать</span>
          </button>
          <button
            onClick={() => setShowConfirm(true)}
            disabled={selectedIds.size === 0 || loading || cleaning}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-blue-600/20"
          >
            <Trash2 className="w-4 h-4" />
            <span>Очистить {formatBytes(totalSelectedBytes)}</span>
          </button>
        </div>
      </div>

      {cleanSuccessMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{cleanSuccessMessage}</span>
        </div>
      )}

      {/* List of items */}
      <div className="space-y-3">
        {loading ? (
          <div className="p-12 text-center text-zinc-400 space-y-3 bg-zinc-900/40 rounded-2xl border border-zinc-800">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-400" />
            <p className="text-sm">Сканирование системных кэшей и временных файлов...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-zinc-400 bg-zinc-900/40 rounded-2xl border border-zinc-800">
            <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-400 mb-2" />
            <p className="text-base font-semibold text-white">Всё чисто!</p>
            <p className="text-xs text-zinc-400 mt-1">Лишних кэшей и мусора не обнаружено.</p>
          </div>
        ) : (
          items.map((item) => {
            const isSelected = selectedIds.has(item.id)
            const isExpanded = expandedId === item.id
            const hasSub = !!item.subItems && item.subItems.length > 0

            return (
              <div
                key={item.id}
                className={`bg-zinc-900/70 border rounded-2xl transition overflow-hidden ${
                  isSelected ? 'border-zinc-700/90' : 'border-zinc-800/60 opacity-75'
                }`}
              >
                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 flex-1 cursor-pointer" onClick={() => toggleSelect(item.id)}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      className="w-4 h-4 rounded text-blue-500 bg-zinc-800 border-zinc-700 focus:ring-0 cursor-pointer"
                    />
                    <div className="p-2.5 bg-zinc-800/70 rounded-xl text-blue-400">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white">{item.name}</h4>
                      <p className="text-xs text-zinc-400">{item.description}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="text-sm font-semibold text-zinc-200">
                      {formatBytes(item.sizeBytes)}
                    </span>
                    {hasSub && (
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                      >
                        {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Sub-items accordion */}
                {hasSub && isExpanded && (
                  <div className="px-6 py-3 bg-zinc-950/40 border-t border-zinc-800/60 space-y-2 max-h-60 overflow-y-auto">
                    {item.subItems!.map((sub, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs py-1 text-zinc-300 border-b border-zinc-800/30 last:border-0">
                        <div className="flex items-center gap-2 truncate max-w-md">
                          <Folder className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0" />
                          <span className="truncate">{sub.name}</span>
                        </div>
                        <span className="text-zinc-400 font-mono">{formatBytes(sub.sizeBytes)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      <ConfirmModal
        isOpen={showConfirm}
        title="Подтвердите очистку"
        description="Выбранные кэши и временные файлы будут безопасно удалены. Это не повлияет на ваши документы и настройки."
        totalBytes={totalSelectedBytes}
        itemCount={selectedItems.length}
        onConfirm={handleCleanConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={cleaning}
      />
    </div>
  )
}
