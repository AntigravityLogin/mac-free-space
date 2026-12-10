import React, { useState, useEffect } from 'react'
import { Smartphone, Tablet, Trash2, RefreshCw, CheckCircle2, ExternalLink, HardDrive, ShieldCheck } from 'lucide-react'
import { MobileBackupInfo } from '../../types'
import { formatBytes } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const MobileSyncView: React.FC = () => {
  const [backups, setBackups] = useState<MobileBackupInfo[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const scan = async () => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.scanMobileSyncBackups()
        setBackups(data)
        setSelectedIds(new Set())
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

  const selectedList = backups.filter(b => selectedIds.has(b.id))
  const totalSelectedBytes = selectedList.reduce((acc, curr) => acc + curr.sizeBytes, 0)

  const handleDeleteConfirm = async () => {
    setDeleting(true)
    try {
      const paths = selectedList.map(b => b.path)
      const res = await window.electronAPI.cleanItems(paths, false)
      setSuccessMessage(`Резервные копии успешно удалены (освобождено ${formatBytes(res.freedBytes)})!`)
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
            <Smartphone className="w-6 h-6 text-sky-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">Резервные копии iOS / iPadOS</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Локальные бэкапы iPhone и iPad, созданные через Finder или iTunes (`MobileSync/Backup`)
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
            className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-rose-600/20"
          >
            <Trash2 className="w-4 h-4" />
            <span>Удалить выбранные ({formatBytes(totalSelectedBytes)})</span>
          </button>
        </div>
      </div>

      {/* Info card */}
      <div className="p-4 bg-sky-950/20 border border-sky-800/40 rounded-2xl flex items-start gap-3">
        <HardDrive className="w-5 h-5 text-sky-400 flex-shrink-0 mt-0.5" />
        <div className="text-xs text-zinc-300 space-y-1">
          <p className="font-semibold text-sky-200">Освобождение дискового пространства</p>
          <p className="text-zinc-400">
            Старые резервные копии устройств часто занимают десятки гигабайт. При удалении файлы перемещаются в Корзину, поэтому вы всегда сможете их восстановить при необходимости.
          </p>
        </div>
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Backups List */}
      <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-zinc-400 space-y-3">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-sky-400" />
            <p className="text-sm">Сканирование папки MobileSync и чтение манифестов бэкапов...</p>
          </div>
        ) : backups.length === 0 ? (
          <div className="p-12 text-center text-zinc-400">
            <ShieldCheck className="w-8 h-8 mx-auto text-zinc-600 mb-2" />
            <p className="text-base font-semibold text-white">Локальные копии не найдены</p>
            <p className="text-xs text-zinc-400 mt-1">
              На вашем Mac нет сохраненных локальных резервных копий устройств iOS/iPadOS.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60">
            {backups.map((b) => {
              const isSelected = selectedIds.has(b.id)
              const isTablet = b.deviceType.toLowerCase().includes('ipad')

              return (
                <div
                  key={b.id}
                  className={`p-4 flex items-center justify-between hover:bg-zinc-800/40 transition cursor-pointer ${
                    isSelected ? 'bg-sky-950/20' : ''
                  }`}
                  onClick={() => toggleSelect(b.id)}
                >
                  <div className="flex items-center gap-4 flex-1 min-w-0 pr-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(b.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="w-4 h-4 rounded text-sky-500 bg-zinc-800 border-zinc-700 cursor-pointer"
                    />

                    <div className="w-10 h-10 rounded-xl bg-zinc-800/90 flex items-center justify-center text-sky-400 flex-shrink-0">
                      {isTablet ? <Tablet className="w-5 h-5" /> : <Smartphone className="w-5 h-5" />}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate">{b.deviceName}</span>
                        {b.iosVersion && (
                          <span className="text-[10px] bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded font-mono">
                            {b.iosVersion}
                          </span>
                        )}
                        <span className="text-[10px] text-zinc-400">{b.deviceType}</span>
                      </div>
                      <p className="text-zinc-500 text-xs mt-0.5">
                        Последняя копия: <strong className="text-zinc-300">{b.lastBackupDate}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 flex-shrink-0">
                    <span className="text-base font-bold text-white font-mono min-w-[90px] text-right">
                      {formatBytes(b.sizeBytes)}
                    </span>
                    <button
                      title="Показать в Finder"
                      onClick={(e) => {
                        e.stopPropagation()
                        window.electronAPI.revealInFinder(b.path)
                      }}
                      className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-700/60 transition"
                    >
                      <ExternalLink className="w-4 h-4" />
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
        title="Удаление резервных копий"
        description="Выбранные резервные копии iOS будут перемещены в Корзину macOS. Убедитесь, что вам больше не требуются эти данные."
        totalBytes={totalSelectedBytes}
        itemCount={selectedList.length}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={deleting}
      />
    </div>
  )
}
