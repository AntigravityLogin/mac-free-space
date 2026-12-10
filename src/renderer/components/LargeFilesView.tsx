import React, { useState, useEffect } from 'react'
import { FileArchive, FolderOpen, ExternalLink, Trash2, RefreshCw, CheckCircle2 } from 'lucide-react'
import { LargeFileInfo } from '../../types'
import { formatBytes, formatDate } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const LargeFilesView: React.FC = () => {
  const [files, setFiles] = useState<LargeFileInfo[]>([])
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set())
  const [minSizeMB, setMinSizeMB] = useState<number>(100)
  const [scanPath, setScanPath] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const scan = async (customDir?: string) => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const targetDir = customDir !== undefined ? customDir : scanPath
        const minSizeBytes = minSizeMB * 1024 * 1024
        const data = await window.electronAPI.scanLargeFiles(targetDir || undefined, minSizeBytes)
        setFiles(data)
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
  }, [minSizeMB])

  const selectFolder = async () => {
    if (window.electronAPI) {
      const selected = await window.electronAPI.selectDirectory()
      if (selected) {
        setScanPath(selected)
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

  const selectAll = () => {
    if (selectedPaths.size === files.length) {
      setSelectedPaths(new Set())
    } else {
      setSelectedPaths(new Set(files.map((f) => f.path)))
    }
  }

  const selectedFiles = files.filter((f) => selectedPaths.has(f.path))
  const totalSelectedBytes = selectedFiles.reduce((acc, curr) => acc + curr.sizeBytes, 0)

  const handleCleanConfirm = async () => {
    setCleaning(true)
    try {
      const paths = Array.from(selectedPaths)
      const res = await window.electronAPI.cleanItems(paths, false)
      setSuccessMessage(`Успешно перемещено в корзину ${formatBytes(res.freedBytes)}!`)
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
          <h2 className="text-2xl font-bold text-white tracking-tight">Большие и старые файлы</h2>
          <p className="text-sm text-zinc-400 mt-0.5">
            Поиск забытых архивов, видеофайлов и объемных документов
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
            className="px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-amber-600/20"
          >
            <Trash2 className="w-4 h-4" />
            <span>В корзину {formatBytes(totalSelectedBytes)}</span>
          </button>
        </div>
      </div>

      {/* Filter Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-400">Порог размера:</span>
          <div className="flex gap-1.5 bg-zinc-950/60 p-1 rounded-xl border border-zinc-800">
            {[50, 100, 500, 1000].map((size) => (
              <button
                key={size}
                onClick={() => setMinSizeMB(size)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                  minSizeMB === size
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                &gt; {size >= 1000 ? `${size / 1000} GB` : `${size} MB`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={selectFolder}
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-medium transition flex items-center gap-2 border border-zinc-700/60"
          >
            <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
            <span>{scanPath ? scanPath.split('/').slice(-2).join('/') : 'Домашняя папка (по умолчанию)'}</span>
          </button>
          {scanPath && (
            <button
              onClick={() => {
                setScanPath('')
                scan('')
              }}
              className="text-xs text-zinc-400 hover:text-zinc-200 underline"
            >
              Сброс
            </button>
          )}
        </div>
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* File List / Table */}
      <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-zinc-400 space-y-3">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-400" />
            <p className="text-sm">Сканирование директорий на наличие тяжелых файлов...</p>
          </div>
        ) : files.length === 0 ? (
          <div className="p-12 text-center text-zinc-400">
            <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-400 mb-2" />
            <p className="text-base font-semibold text-white">Файлов больше {minSizeMB} МБ не найдено</p>
            <p className="text-xs text-zinc-400 mt-1">Попробуйте уменьшить порог размера или выбрать другую папку.</p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60 max-h-[460px] overflow-y-auto">
            <div className="p-3 bg-zinc-950/40 text-xs font-semibold text-zinc-400 flex items-center justify-between sticky top-0 backdrop-blur-md">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={selectedPaths.size === files.length && files.length > 0}
                  onChange={selectAll}
                  className="w-4 h-4 rounded text-blue-500 bg-zinc-800 border-zinc-700 cursor-pointer"
                />
                <span>Имя файла ({files.length})</span>
              </div>
              <div className="flex gap-12 pr-6">
                <span>Изменен</span>
                <span>Размер</span>
              </div>
            </div>

            {files.map((file) => {
              const isSelected = selectedPaths.has(file.path)
              return (
                <div
                  key={file.path}
                  className={`p-3 flex items-center justify-between text-xs hover:bg-zinc-800/40 transition ${
                    isSelected ? 'bg-blue-600/10' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0 pr-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(file.path)}
                      className="w-4 h-4 rounded text-blue-500 bg-zinc-800 border-zinc-700 cursor-pointer"
                    />
                    <FileArchive className="w-4 h-4 text-amber-400 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-white font-medium truncate">{file.name}</p>
                      <p className="text-zinc-500 font-mono text-[10px] truncate max-w-md">{file.path}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-8 flex-shrink-0">
                    <span className="text-zinc-400">{formatDate(file.lastModified)}</span>
                    <span className="text-zinc-200 font-bold font-mono min-w-[70px] text-right">
                      {formatBytes(file.sizeBytes)}
                    </span>
                    <button
                      title="Показать в Finder"
                      onClick={() => window.electronAPI.revealInFinder(file.path)}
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
        title="Перемещение файлов в Корзину"
        description="Выбранные файлы будут перемещены в Корзину macOS. Вы сможете восстановить их при необходимости."
        totalBytes={totalSelectedBytes}
        itemCount={selectedFiles.length}
        onConfirm={handleCleanConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={cleaning}
      />
    </div>
  )
}
