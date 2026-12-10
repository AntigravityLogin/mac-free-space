import React, { useState, useEffect } from 'react'
import {
  Send,
  Trash2,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  MessageCircle,
  Phone,
  Gamepad2,
  Hash,
  Video,
  AlertTriangle
} from 'lucide-react'
import { MessengerCacheItem } from '../../types'
import { formatBytes } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const MessengersView: React.FC = () => {
  const [messengers, setMessengers] = useState<MessengerCacheItem[]>([])
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const scan = async () => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.scanMessengerCaches()
        setMessengers(data)
        // Por defecto, solo los elementos marcados como seguros
        const safePaths: string[] = []
        data.forEach((m: MessengerCacheItem) => m.paths.forEach((p) => { if (p.safe) safePaths.push(p.path) }))
        setSelectedPaths(new Set(safePaths))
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

  const toggleSelectPath = (p: string) => {
    const next = new Set(selectedPaths)
    if (next.has(p)) next.delete(p)
    else next.add(p)
    setSelectedPaths(next)
  }

  const toggleSelectMessenger = (m: MessengerCacheItem) => {
    const next = new Set(selectedPaths)
    const mPaths = m.paths.map(p => p.path)
    const allSelected = mPaths.every(p => next.has(p))

    if (allSelected) {
      mPaths.forEach(p => next.delete(p))
    } else {
      mPaths.forEach(p => next.add(p))
    }
    setSelectedPaths(next)
  }

  const getMessengerIcon = (iconName: string) => {
    switch (iconName) {
      case 'Send': return <Send className="w-6 h-6 text-sky-400" />
      case 'MessageCircle': return <MessageCircle className="w-6 h-6 text-emerald-400" />
      case 'Phone': return <Phone className="w-6 h-6 text-violet-400" />
      case 'Gamepad2': return <Gamepad2 className="w-6 h-6 text-indigo-400" />
      case 'Hash': return <Hash className="w-6 h-6 text-rose-400" />
      case 'Video': return <Video className="w-6 h-6 text-cyan-400" />
      default: return <MessageCircle className="w-6 h-6 text-indigo-400" />
    }
  }

  const totalSelectedBytes = messengers
    .flatMap(m => m.paths)
    .filter(p => selectedPaths.has(p.path))
    .reduce((acc, curr) => acc + curr.sizeBytes, 0)

  const anyUnsafeSelected = messengers
    .flatMap(m => m.paths)
    .some(p => selectedPaths.has(p.path) && !p.safe)

  const handleDeleteConfirm = async () => {
    setDeleting(true)
    try {
      const paths = Array.from(selectedPaths)
      const res = await window.electronAPI.cleanItems(paths, false)
      setSuccessMessage(`Кэши мессенджеров очищены (освобождено ${formatBytes(res.freedBytes)})!`)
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
            <Send className="w-6 h-6 text-sky-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">Очистка мессенджеров</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Кэши и временные файлы Telegram, WhatsApp, Viber, Discord, Slack и imo. По умолчанию отмечены только безопасные элементы.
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
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-blue-600/20"
          >
            <Trash2 className="w-4 h-4" />
            <span>Очистить ({formatBytes(totalSelectedBytes)})</span>
          </button>
        </div>
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Messenger cards */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-16 text-center text-zinc-400 space-y-3 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-sky-400" />
            <p className="text-sm">Сканирование кэшей мессенджеров...</p>
          </div>
        ) : messengers.length === 0 ? (
          <div className="p-16 text-center text-zinc-400 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
            <ShieldCheck className="w-10 h-10 mx-auto text-zinc-600 mb-2" />
            <p className="text-base font-semibold text-white">Кэши мессенджеров чисты</p>
            <p className="text-xs text-zinc-400 mt-1">Не найдено мессенджеров с объёмными кэшами (Telegram, WhatsApp, Viber, Discord, Slack, imo).</p>
          </div>
        ) : (
          messengers.map((m) => {
            const mPaths = m.paths.map(p => p.path)
            const allSelected = mPaths.every(p => selectedPaths.has(p))
            const someSelected = mPaths.some(p => selectedPaths.has(p))

            return (
              <div key={m.id} className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-800/60">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      ref={el => {
                        if (el) el.indeterminate = someSelected && !allSelected
                      }}
                      onChange={() => toggleSelectMessenger(m)}
                      className="w-4 h-4 rounded text-blue-500 bg-zinc-800 border-zinc-700 cursor-pointer"
                    />

                    <div className="w-9 h-9 rounded-xl bg-zinc-800/90 flex items-center justify-center">
                      {getMessengerIcon(m.iconName)}
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-white">{m.messengerName}</h3>
                      <p className="text-[11px] text-zinc-400">{m.paths.length} категории кэшей</p>
                    </div>
                  </div>

                  <span className="text-sm font-bold text-white font-mono">
                    {formatBytes(m.totalSizeBytes)}
                  </span>
                </div>

                {/* Sub-paths */}
                <div className="space-y-1.5 pl-9">
                  {m.paths.map((p, idx) => {
                    const isSelected = selectedPaths.has(p.path)

                    return (
                      <div
                        key={idx}
                        className={`p-2 rounded-xl flex items-center justify-between text-xs transition ${
                          isSelected ? 'bg-blue-950/20' : 'bg-zinc-950/40 hover:bg-zinc-800/30'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 pr-4">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectPath(p.path)}
                            className="w-3.5 h-3.5 rounded text-blue-500 bg-zinc-800 border-zinc-700 cursor-pointer"
                          />
                          {!p.safe && (
                            <span title="Este elemento puede borrar medios o requerir volver a iniciar sesión" className="flex-shrink-0">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                            </span>
                          )}
                          <span className="text-zinc-200 font-medium">{p.type}</span>
                          <span className="font-mono text-[10px] text-zinc-500 truncate max-w-sm">{p.path}</span>
                        </div>

                        <div className="flex items-center gap-4 flex-shrink-0">
                          <span className="font-mono font-bold text-zinc-300">
                            {formatBytes(p.sizeBytes)}
                          </span>
                          <button
                            title="Показать в Finder"
                            onClick={() => window.electronAPI.revealInFinder(p.path)}
                            className="text-zinc-500 hover:text-white"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })
        )}
      </div>

      <ConfirmModal
        isOpen={showConfirm}
        title="Очистка кэшей мессенджеров"
        description={
          anyUnsafeSelected
            ? 'Внимание: среди выбранных есть элементы с предупреждением (⚠). Они могут удалить скачанные медиафайлы или потребовать повторного входа. Файлы будут перемещены в Корзину.'
            : 'Выбранные временные файлы и кэши будут безопасно перемещены в Корзину. Сообщения, чаты и аккаунты затронуты НЕ будут.'
        }
        totalBytes={totalSelectedBytes}
        itemCount={selectedPaths.size}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={deleting}
      />
    </div>
  )
}
