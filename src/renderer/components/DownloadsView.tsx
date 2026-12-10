import React, { useState, useEffect } from 'react'
import { Download, Search, Trash2, RefreshCw, CheckCircle2, ExternalLink, Package, Archive, FileText, Film, FolderX } from 'lucide-react'
import { DownloadItem } from '../../types'
import { formatBytes, formatDate } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const DownloadsView: React.FC = () => {
  const [items, setItems] = useState<DownloadItem[]>([])
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [activeCategory, setActiveCategory] = useState<string>('all')
  const [searchTerm, setSearchTerm] = useState('')

  const scan = async () => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.scanDownloads()
        setItems(data)
        // Auto-select installers older than 30 days
        const autoSelected = new Set<string>(
          data
            .filter((i: DownloadItem) => i.category === 'installer' || i.ageCategory === 'old')
            .map((i: DownloadItem) => i.path)
        )
        setSelectedPaths(autoSelected)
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

  const toggleSelect = (p: string) => {
    const next = new Set(selectedPaths)
    if (next.has(p)) next.delete(p)
    else next.add(p)
    setSelectedPaths(next)
  }

  const selectCategory = (cat: 'installer' | 'old' | 'all') => {
    if (cat === 'all') {
      setSelectedPaths(new Set(items.map(i => i.path)))
    } else if (cat === 'installer') {
      setSelectedPaths(new Set(items.filter(i => i.category === 'installer').map(i => i.path)))
    } else if (cat === 'old') {
      setSelectedPaths(new Set(items.filter(i => i.ageCategory === 'old' || i.ageCategory === 'quarter').map(i => i.path)))
    }
  }

  const clearSelection = () => setSelectedPaths(new Set())

  const filteredItems = items.filter(i => {
    const matchesSearch = i.name.toLowerCase().includes(searchTerm.toLowerCase())
    if (!matchesSearch) return false
    if (activeCategory === 'all') return true
    if (activeCategory === 'installers') return i.category === 'installer'
    if (activeCategory === 'archives') return i.category === 'archive'
    if (activeCategory === 'media') return i.category === 'media'
    if (activeCategory === 'documents') return i.category === 'document'
    if (activeCategory === 'old') return i.ageCategory === 'old' || i.ageCategory === 'quarter'
    return true
  })

  const selectedItemsList = items.filter(i => selectedPaths.has(i.path))
  const totalSelectedBytes = selectedItemsList.reduce((acc, curr) => acc + curr.sizeBytes, 0)
  const totalDownloadsBytes = items.reduce((acc, curr) => acc + curr.sizeBytes, 0)

  const handleDeleteConfirm = async () => {
    setDeleting(true)
    try {
      const paths = Array.from(selectedPaths)
      const res = await window.electronAPI.cleanItems(paths, false)
      setSuccessMessage(`Успешно перемещено в Корзину ${res.deletedPaths.length} файлов из Загрузок (освобождено ${formatBytes(res.freedBytes)})!`)
      setShowConfirm(false)
      await scan()
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setDeleting(false)
    }
  }

  const getCategoryIcon = (cat: string) => {
    switch (cat) {
      case 'installer': return <Package className="w-4 h-4 text-amber-400" />
      case 'archive': return <Archive className="w-4 h-4 text-indigo-400" />
      case 'media': return <Film className="w-4 h-4 text-pink-400" />
      case 'document': return <FileText className="w-4 h-4 text-emerald-400" />
      default: return <Download className="w-4 h-4 text-zinc-400" />
    }
  }

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <Download className="w-6 h-6 text-teal-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">Органайзер загрузок</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Очистка забытых установщиков (.dmg, .pkg), старых архивов и временных файлов в `~/Downloads`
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
            className="px-4 py-2 bg-teal-600 hover:bg-teal-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-teal-600/20"
          >
            <Trash2 className="w-4 h-4" />
            <span>Очистить выбранные ({formatBytes(totalSelectedBytes)})</span>
          </button>
        </div>
      </div>

      {/* Categories & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: 'Все файлы' },
            { id: 'installers', label: '📦 Установщики (.dmg/.pkg)' },
            { id: 'archives', label: '🗄️ Архивы (.zip/.rar)' },
            { id: 'old', label: '⏳ Старше 3 месяцев' },
            { id: 'documents', label: '📄 Документы' }
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition ${
                activeCategory === cat.id
                  ? 'bg-teal-600/20 text-teal-300 border border-teal-500/40'
                  : 'bg-zinc-800/60 text-zinc-400 hover:text-white border border-transparent'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Поиск в загрузках..."
            className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-teal-500"
          />
        </div>
      </div>

      {/* Quick selection bar */}
      <div className="flex items-center justify-between text-xs px-2 text-zinc-400">
        <div className="flex items-center gap-3">
          <span>Быстрый выбор:</span>
          <button onClick={() => selectCategory('installer')} className="text-amber-400 hover:underline">
            Только установщики
          </button>
          <span className="text-zinc-600">•</span>
          <button onClick={() => selectCategory('old')} className="text-teal-400 hover:underline">
            Старые файлы (&gt;90 дней)
          </button>
          <span className="text-zinc-600">•</span>
          <button onClick={clearSelection} className="text-zinc-400 hover:text-zinc-200">
            Сбросить выбор
          </button>
        </div>
        <div>
          Всего в Загрузках: <strong className="text-white">{formatBytes(totalDownloadsBytes)}</strong>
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
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-teal-400" />
            <p className="text-sm">Анализ папки Загрузки и группировка файлов...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center text-zinc-400 space-y-2">
            <FolderX className="w-8 h-8 mx-auto text-zinc-600 mb-2" />
            <p className="text-base font-semibold text-white">Файлы не найдены</p>
            <p className="text-xs text-zinc-400">В выбранной категории нет подходящих файлов.</p>
            <p className="text-[11px] text-zinc-500 max-w-md mx-auto mt-2">
              💡 Если в папке Загрузки есть файлы, но они не видны — убедитесь, что приложению (или Terminal / Cursor в dev-режиме) выдан <strong>Полный доступ к диску</strong> в Системных настройках macOS.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60 max-h-[480px] overflow-y-auto">
            {filteredItems.map((item) => {
              const isSelected = selectedPaths.has(item.path)
              return (
                <div
                  key={item.id}
                  className={`p-3.5 flex items-center justify-between text-xs hover:bg-zinc-800/40 transition ${
                    isSelected ? 'bg-teal-950/20' : ''
                  }`}
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0 pr-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(item.path)}
                      className="w-4 h-4 rounded text-teal-500 bg-zinc-800 border-zinc-700 cursor-pointer"
                    />

                    <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center flex-shrink-0">
                      {getCategoryIcon(item.category)}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-white truncate">{item.name}</span>
                        {item.ageCategory === 'old' && (
                          <span className="text-[9px] bg-rose-500/10 text-rose-300 border border-rose-500/20 px-1.5 py-0.5 rounded">
                            &gt; 6 мес
                          </span>
                        )}
                        {item.category === 'installer' && (
                          <span className="text-[9px] bg-amber-500/10 text-amber-300 border border-amber-500/20 px-1.5 py-0.5 rounded">
                            Инсталлятор
                          </span>
                        )}
                      </div>
                      <p className="text-zinc-500 text-[10px] truncate max-w-md mt-0.5">
                        Изменен: {formatDate(item.lastModified)} • {item.extension}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 flex-shrink-0">
                    <span className="text-sm font-bold text-white font-mono min-w-[80px] text-right">
                      {formatBytes(item.sizeBytes)}
                    </span>
                    <button
                      title="Показать в Finder"
                      onClick={() => window.electronAPI.revealInFinder(item.path)}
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
        title="Очистка папки Загрузки"
        description="Выбранные файлы будут перемещены в Корзину macOS. Вы сможете восстановить их в любой момент."
        totalBytes={totalSelectedBytes}
        itemCount={selectedItemsList.length}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={deleting}
      />
    </div>
  )
}
