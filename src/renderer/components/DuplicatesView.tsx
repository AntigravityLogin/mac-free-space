import React, { useState, useEffect } from 'react'
import { Copy, FolderOpen, ExternalLink, Trash2, RefreshCw, CheckCircle2, Wand2 } from 'lucide-react'
import { DuplicateGroup } from '../../types'
import { formatBytes, formatDate } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const DuplicatesView: React.FC = () => {
  const [groups, setGroups] = useState<DuplicateGroup[]>([])
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set())
  const [searchDir, setSearchDir] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const scan = async (customDir?: string) => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const target = customDir !== undefined ? customDir : searchDir
        const data = await window.electronAPI.scanDuplicates(target || undefined, 1024 * 1024)
        setGroups(data)
        // Auto-select duplicates except the first (oldest) one in each group
        autoSelectDuplicates(data)
      }
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setLoading(false)
    }
  }

  const autoSelectDuplicates = (currentGroups: DuplicateGroup[]) => {
    const toSelect = new Set<string>()
    currentGroups.forEach((g) => {
      // Keep first file, select the rest as duplicates
      g.files.slice(1).forEach((f) => toSelect.add(f.path))
    })
    setSelectedPaths(toSelect)
  }

  useEffect(() => {
    scan()
  }, [])

  const selectFolder = async () => {
    if (window.electronAPI) {
      const selected = await window.electronAPI.selectDirectory()
      if (selected) {
        setSearchDir(selected)
        scan(selected)
      }
    }
  }

  const toggleSelect = (filePath: string) => {
    const next = new Set(selectedPaths)
    if (next.has(filePath)) {
      next.delete(filePath)
    } else {
      next.add(filePath)
    }
    setSelectedPaths(next)
  }

  // Calculate wasted bytes from selected files
  let totalWastedBytes = 0
  groups.forEach((g) => {
    g.files.forEach((f) => {
      if (selectedPaths.has(f.path)) {
        totalWastedBytes += g.sizeBytes
      }
    })
  })

  const handleCleanConfirm = async () => {
    setCleaning(true)
    try {
      const paths = Array.from(selectedPaths)
      const res = await window.electronAPI.cleanItems(paths, false)
      setSuccessMessage(`Успешно удалено дубликатов на ${formatBytes(res.freedBytes)}!`)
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
          <h2 className="text-2xl font-bold text-white tracking-tight">Поиск дубликатов</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Точное определение копий файлов по их SHA-256 хешу
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => scan()}
            disabled={loading || cleaning}
            className="px-3.5 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 transition flex items-center gap-2 text-xs font-medium border border-zinc-700/60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Сканировать</span>
          </button>
          <button
            onClick={() => setShowConfirm(true)}
            disabled={selectedPaths.size === 0 || loading || cleaning}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-purple-600/20"
          >
            <Trash2 className="w-4 h-4" />
            <span>Удалить дубликаты {formatBytes(totalWastedBytes)}</span>
          </button>
        </div>
      </div>

      {/* Control bar */}
      <div className="flex items-center justify-between p-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
        <button
          onClick={selectFolder}
          className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-medium transition flex items-center gap-2 border border-zinc-700/60"
        >
          <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
          <span>{searchDir ? searchDir.split('/').slice(-2).join('/') : 'Папка Загрузки (по умолчанию)'}</span>
        </button>

        {groups.length > 0 && (
          <button
            onClick={() => autoSelectDuplicates(groups)}
            className="px-3 py-1.5 bg-purple-500/10 hover:bg-purple-500/20 text-purple-400 border border-purple-500/30 rounded-xl text-xs font-medium transition flex items-center gap-2"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Авто-выбор дубликатов (оставить оригиналы)</span>
          </button>
        )}
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Duplicates Groups */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-12 text-center text-zinc-400 space-y-3 bg-zinc-900/40 rounded-2xl border border-zinc-800">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-purple-400" />
            <p className="text-sm">Трёхуровневое хеширование и поиск идентичных файлов...</p>
          </div>
        ) : groups.length === 0 ? (
          <div className="p-12 text-center text-zinc-400 bg-zinc-900/40 rounded-2xl border border-zinc-800 space-y-1.5">
            <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-400 mb-2" />
            <p className="text-base font-semibold text-white">Дубликатов не найдено</p>
            <p className="text-xs text-zinc-400">В выбранных директориях все файлы уникальны или папки пусты.</p>
            <p className="text-[11px] text-zinc-500 max-w-md mx-auto mt-2">
              💡 Если каталоги защищены macOS (Downloads / Documents) — убедитесь, что приложению выдан <strong>Полный доступ к диску</strong>.
            </p>
          </div>
        ) : (
          groups.map((group, gIdx) => (
            <div key={gIdx} className="bg-zinc-900/70 border border-zinc-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-zinc-800/60 text-xs">
                <div className="flex items-center gap-2">
                  <Copy className="w-4 h-4 text-purple-400" />
                  <span className="font-semibold text-white">Группа {gIdx + 1} ({group.files.length} копии)</span>
                </div>
                <span className="font-mono text-zinc-400">Размер копии: <strong className="text-zinc-200">{formatBytes(group.sizeBytes)}</strong></span>
              </div>

              <div className="space-y-2">
                {group.files.map((file, fIdx) => {
                  const isSelected = selectedPaths.has(file.path)
                  const isOriginal = fIdx === 0
                  return (
                    <div
                      key={file.path}
                      className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition ${
                        isSelected
                          ? 'bg-purple-600/10 border-purple-500/30'
                          : 'bg-zinc-950/40 border-zinc-800/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0 pr-4">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(file.path)}
                          className="w-4 h-4 rounded text-purple-500 bg-zinc-800 border-zinc-700 cursor-pointer"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-white font-medium truncate">{file.name}</span>
                            {isOriginal && (
                              <span className="px-1.5 py-0.5 text-[9px] bg-blue-500/20 text-blue-400 rounded-md font-semibold">
                                Оригинал
                              </span>
                            )}
                          </div>
                          <p className="text-zinc-500 font-mono text-[10px] truncate max-w-md">{file.path}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 flex-shrink-0">
                        <span className="text-zinc-400">{formatDate(file.lastModified)}</span>
                        <button
                          title="Показать в Finder"
                          onClick={() => window.electronAPI.revealInFinder(file.path)}
                          className="p-1 text-zinc-400 hover:text-white hover:bg-zinc-700/60 rounded-lg transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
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
        title="Удаление дубликатов"
        description="Выбранные дубликаты будут перемещены в Корзину. Оригиналы файлов останутся на месте."
        totalBytes={totalWastedBytes}
        itemCount={selectedPaths.size}
        onConfirm={handleCleanConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={cleaning}
      />
    </div>
  )
}
