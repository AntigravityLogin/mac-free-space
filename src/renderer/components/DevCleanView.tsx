import React, { useState, useEffect } from 'react'
import { Trash2, CheckCircle2, RefreshCw, Terminal } from 'lucide-react'
import { CleanableItem } from '../../types'
import { formatBytes } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const DevCleanView: React.FC = () => {
  const [items, setItems] = useState<CleanableItem[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [cleanSuccessMessage, setCleanSuccessMessage] = useState<string | null>(null)

  const scan = async () => {
    setLoading(true)
    setCleanSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.scanDevClean()
        setItems(data)
        // Select all by default
        setSelectedIds(new Set(data.map((i: CleanableItem) => i.id)))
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
      const pathsToDelete = selectedItems.flatMap((i) =>
        i.subItems && i.subItems.length > 0 ? i.subItems.map((s) => s.path) : [i.path]
      )
      // Dev caches can be deleted permanently to save trash space
      const res = await window.electronAPI.cleanItems(pathsToDelete, true)
      setCleanSuccessMessage(`Успешно освобождено ${formatBytes(res.freedBytes)} в среде разработки!`)
      setShowConfirm(false)
      await scan()
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setCleaning(false)
    }
  }

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Очистка для разработчиков</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Удаление промежуточных сборок Xcode, кэшей NPM/Pip/Homebrew и временных пакетов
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
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-emerald-600/20"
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
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-emerald-400" />
            <p className="text-sm">Поиск кэшей Xcode, Node, Python, Homebrew, Rust, Gradle...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-zinc-400 bg-zinc-900/40 rounded-2xl border border-zinc-800">
            <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-400 mb-2" />
            <p className="text-base font-semibold text-white">Кэши разработчика пусты</p>
            <p className="text-xs text-zinc-400 mt-1">Кэшей Xcode, npm или других пакетов не обнаружено.</p>
          </div>
        ) : (
          items.map((item) => {
            const isSelected = selectedIds.has(item.id)
            return (
              <div
                key={item.id}
                onClick={() => toggleSelect(item.id)}
                className={`p-4 bg-zinc-900/70 border rounded-2xl transition cursor-pointer flex items-center justify-between gap-4 ${
                  isSelected ? 'border-emerald-500/40 bg-zinc-900/90' : 'border-zinc-800/60 opacity-70'
                }`}
              >
                <div className="flex items-center gap-3.5 flex-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => {}}
                    className="w-4 h-4 rounded text-emerald-500 bg-zinc-800 border-zinc-700 focus:ring-0 cursor-pointer"
                  />
                  <div className="p-2.5 bg-emerald-500/10 text-emerald-400 rounded-xl border border-emerald-500/20">
                    <Terminal className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white">{item.name}</h4>
                    <p className="text-xs text-zinc-400 mt-0.5">{item.description}</p>
                    <p className="text-[11px] text-zinc-500 font-mono mt-1">{item.path}</p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-base font-bold text-emerald-400">
                    {formatBytes(item.sizeBytes)}
                  </span>
                </div>
              </div>
            )
          })
        )}
      </div>

      <ConfirmModal
        isOpen={showConfirm}
        title="Очистка кэшей разработчика"
        description="Выбранные кэши инструментов разработки будут удалены. Следующая сборка или установка пакетов загрузит свежие зависимости автоматически."
        totalBytes={totalSelectedBytes}
        itemCount={selectedItems.length}
        onConfirm={handleCleanConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={cleaning}
      />
    </div>
  )
}
