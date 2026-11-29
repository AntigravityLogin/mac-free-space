import React from 'react'
import { AlertTriangle, Trash2, X } from 'lucide-react'
import { formatBytes } from '../utils/format'

interface ConfirmModalProps {
  isOpen: boolean
  title: string
  description: string
  totalBytes: number
  itemCount: number
  onConfirm: () => void
  onCancel: () => void
  isDeleting?: boolean
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  description,
  totalBytes,
  itemCount,
  onConfirm,
  onCancel,
  isDeleting = false
}) => {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-zinc-900 border border-zinc-700/80 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-white">{title}</h3>
          </div>
          <button
            onClick={onCancel}
            disabled={isDeleting}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-zinc-300 leading-relaxed">{description}</p>

        <div className="bg-zinc-950/60 p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-sm">
          <span className="text-zinc-400">Будет освобождено:</span>
          <span className="font-semibold text-emerald-400">
            {formatBytes(totalBytes)} ({itemCount} {itemCount === 1 ? 'элемент' : 'элементов'})
          </span>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            onClick={onCancel}
            disabled={isDeleting}
            className="px-4 py-2 text-sm font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-xl transition"
          >
            Отмена
          </button>
          <button
            onClick={onConfirm}
            disabled={isDeleting}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-500 rounded-xl shadow-lg shadow-rose-600/20 transition disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>{isDeleting ? 'Очистка...' : 'Подтвердить очистку'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
