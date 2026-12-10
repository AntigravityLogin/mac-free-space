import React, { useState, useEffect } from 'react'
import { Image, Trash2, RefreshCw, CheckCircle2, ExternalLink, FolderOpen } from 'lucide-react'
import { SimilarPhotoGroup } from '../../types'
import { formatBytes } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const SimilarPhotosView: React.FC = () => {
  const [groups, setGroups] = useState<SimilarPhotoGroup[]>([])
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [customDir, setCustomDir] = useState<string | null>(null)
  const [similarityThreshold, setSimilarityThreshold] = useState<number>(8) // Hamming dist 8 (~88% similarity)

  const scan = async () => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.scanSimilarPhotos(customDir || undefined, similarityThreshold)
        setGroups(data)
      }
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    scan()
  }, [customDir, similarityThreshold])

  const handleSelectFolder = async () => {
    try {
      const selected = await window.electronAPI.selectDirectory()
      if (selected) {
        setCustomDir(selected)
      }
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    }
  }

  const toggleSelectPhoto = (groupId: string, photoPath: string) => {
    setGroups(prev =>
      prev.map(g => {
        if (g.id !== groupId) return g
        return {
          ...g,
          photos: g.photos.map(p => {
            if (p.path === photoPath) {
              return { ...p, selectedForDeletion: !p.selectedForDeletion }
            }
            return p
          })
        }
      })
    )
  }

  const selectAllDuplicates = () => {
    setGroups(prev =>
      prev.map(g => ({
        ...g,
        photos: g.photos.map((p, idx) => ({
          ...p,
          selectedForDeletion: idx > 0 // Keep largest/first, select rest
        }))
      }))
    )
  }

  const unselectAll = () => {
    setGroups(prev =>
      prev.map(g => ({
        ...g,
        photos: g.photos.map(p => ({
          ...p,
          selectedForDeletion: false
        }))
      }))
    )
  }

  const selectedPhotos = groups.flatMap(g => g.photos.filter(p => p.selectedForDeletion))
  const totalSelectedBytes = selectedPhotos.reduce((acc, curr) => acc + curr.sizeBytes, 0)

  const handleDeleteConfirm = async () => {
    setDeleting(true)
    try {
      const paths = selectedPhotos.map(p => p.path)
      const res = await window.electronAPI.cleanItems(paths, false)
      setSuccessMessage(`Успешно перемещено в Корзину ${res.deletedPaths.length} фото (освобождено ${formatBytes(res.freedBytes)})!`)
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
            <Image className="w-6 h-6 text-pink-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">Поиск похожих фотографий</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Поиск серийных снимков, ресайзов и дубликатов с помощью перцептивного хеша (dHash)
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
            disabled={selectedPhotos.length === 0 || loading || deleting}
            className="px-4 py-2 bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-pink-600/20"
          >
            <Trash2 className="w-4 h-4" />
            <span>Удалить копии ({formatBytes(totalSelectedBytes)})</span>
          </button>
        </div>
      </div>

      {/* Controls & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
        <div className="flex items-center gap-3">
          <button
            onClick={handleSelectFolder}
            className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium border border-zinc-700/60 flex items-center gap-2"
          >
            <FolderOpen className="w-3.5 h-3.5 text-pink-400" />
            <span className="truncate max-w-[200px]">{customDir || 'Папка Изображения (~/Pictures)'}</span>
          </button>

          {customDir && (
            <button
              onClick={() => setCustomDir(null)}
              className="text-xs text-zinc-500 hover:text-zinc-300 underline"
            >
              Сбросить
            </button>
          )}

          <span className="text-zinc-600">•</span>
          <div className="flex items-center gap-2">
            <button onClick={selectAllDuplicates} className="text-xs text-blue-400 hover:text-blue-300 font-medium">
              Автовыбор копий
            </button>
            <span className="text-zinc-600">/</span>
            <button onClick={unselectAll} className="text-xs text-zinc-400 hover:text-zinc-200">
              Снять выбор
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-400">Порог схожести:</span>
          <select
            value={similarityThreshold}
            onChange={(e) => setSimilarityThreshold(Number(e.target.value))}
            className="bg-zinc-950/80 border border-zinc-800 rounded-xl px-3 py-1 text-xs text-white focus:outline-none focus:border-pink-500"
          >
            <option value={4}>Очень высокая (94%+)</option>
            <option value={8}>Высокая (88%+)</option>
            <option value={12}>Средняя (80%+)</option>
          </select>
        </div>
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Groups List */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-16 text-center text-zinc-400 space-y-3 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-pink-400" />
            <p className="text-sm">Сканирование фото, генерация миниатюр и перцептивный dHash анализ...</p>
          </div>
        ) : groups.length === 0 ? (
          <div className="p-16 text-center text-zinc-400 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
            <Image className="w-10 h-10 mx-auto text-zinc-600 mb-2" />
            <p className="text-base font-semibold text-white">Похожих фотографий не найдено</p>
            <p className="text-xs text-zinc-400 mt-1">Все изображения в выбранной директории уникальны.</p>
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.id} className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs pb-2 border-b border-zinc-800/60">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-white">Серия из {group.photos.length} снимков</span>
                  <span className="px-2 py-0.5 rounded bg-pink-500/20 text-pink-300 font-mono text-[10px]">
                    ~{group.similarityPercent}% схожесть
                  </span>
                </div>
                <span className="text-zinc-400 font-mono">
                  Общий объём группы: <strong className="text-zinc-200">{formatBytes(group.totalSizeBytes)}</strong>
                </span>
              </div>

              {/* Photo Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {group.photos.map((photo, idx) => {
                  const isSelected = photo.selectedForDeletion
                  return (
                    <div
                      key={photo.path}
                      onClick={() => toggleSelectPhoto(group.id, photo.path)}
                      className={`relative group rounded-xl p-2 border transition cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? 'bg-rose-950/20 border-rose-500/40'
                          : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      {/* Badge for original (first) */}
                      {idx === 0 && (
                        <span className="absolute top-3 left-3 z-10 px-1.5 py-0.5 rounded bg-emerald-500 text-[9px] font-bold text-white shadow">
                          Оригинал
                        </span>
                      )}

                      {/* Checkbox */}
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectPhoto(group.id, photo.path)}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute top-3 right-3 z-10 w-4 h-4 rounded text-rose-500 bg-zinc-900 border-zinc-700 cursor-pointer"
                      />

                      {/* Thumbnail Preview */}
                      <div className="w-full h-32 bg-zinc-900 rounded-lg overflow-hidden flex items-center justify-center mb-2">
                        {photo.previewBase64 ? (
                          <img
                            src={photo.previewBase64}
                            alt={photo.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                          />
                        ) : (
                          <Image className="w-8 h-8 text-zinc-600" />
                        )}
                      </div>

                      {/* Photo details */}
                      <div className="space-y-1 text-[11px]">
                        <p className="font-medium text-white truncate" title={photo.name}>
                          {photo.name}
                        </p>
                        <div className="flex items-center justify-between text-zinc-400 font-mono text-[10px]">
                          <span>{formatBytes(photo.sizeBytes)}</span>
                          <button
                            title="Показать в Finder"
                            onClick={(e) => {
                              e.stopPropagation()
                              window.electronAPI.revealInFinder(photo.path)
                            }}
                            className="text-zinc-500 hover:text-white"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmModal
        isOpen={showConfirm}
        title="Удаление похожих фото"
        description="Выбранные дубликаты и копии фотографий будут перемещены в Корзину macOS."
        totalBytes={totalSelectedBytes}
        itemCount={selectedPhotos.length}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={deleting}
      />
    </div>
  )
}
