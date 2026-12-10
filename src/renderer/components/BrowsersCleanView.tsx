import React, { useState, useEffect } from 'react'
import { Globe, Trash2, RefreshCw, CheckCircle2, ExternalLink, ShieldCheck, Compass, Flame, Shield, Globe2 } from 'lucide-react'
import { BrowserCacheItem } from '../../types'
import { formatBytes } from '../utils/format'
import { ConfirmModal } from './ConfirmModal'

export const BrowsersCleanView: React.FC = () => {
  const [browsers, setBrowsers] = useState<BrowserCacheItem[]>([])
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
        const data = await window.electronAPI.scanBrowserCaches()
        setBrowsers(data)
        // Select all by default
        const allPaths: string[] = []
        data.forEach((b: BrowserCacheItem) => b.paths.forEach((p: { path: string }) => allPaths.push(p.path)))
        setSelectedPaths(new Set(allPaths))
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

  const toggleSelectBrowser = (browser: BrowserCacheItem) => {
    const next = new Set(selectedPaths)
    const browserPaths = browser.paths.map(p => p.path)
    const allSelected = browserPaths.every(p => next.has(p))

    if (allSelected) {
      browserPaths.forEach(p => next.delete(p))
    } else {
      browserPaths.forEach(p => next.add(p))
    }
    setSelectedPaths(next)
  }

  const getBrowserIcon = (iconName: string) => {
    switch (iconName) {
      case 'Compass': return <Compass className="w-6 h-6 text-blue-400" />
      case 'Chrome': return <Globe className="w-6 h-6 text-yellow-400" />
      case 'Yandex': return <Globe className="w-6 h-6 text-red-500" />
      case 'Flame': return <Flame className="w-6 h-6 text-orange-400" />
      case 'Shield': return <Shield className="w-6 h-6 text-orange-500" />
      default: return <Globe2 className="w-6 h-6 text-indigo-400" />
    }
  }

  const totalSelectedBytes = browsers
    .flatMap(b => b.paths)
    .filter(p => selectedPaths.has(p.path))
    .reduce((acc, curr) => acc + curr.sizeBytes, 0)

  const handleDeleteConfirm = async () => {
    setDeleting(true)
    try {
      const paths = Array.from(selectedPaths)
      const res = await window.electronAPI.cleanItems(paths, false)
      setSuccessMessage(`Кэши браузеров очищены (освобождено ${formatBytes(res.freedBytes)})!`)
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
            <Globe className="w-6 h-6 text-blue-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">Очистка веб-браузеров</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Глубокая очистка медиа-кэшей, шейдеров и кэшей страниц Chrome, Chrome Beta, Yandex Browser, Safari, Arc, Firefox, Brave, Edge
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

      {/* Browser cards */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-16 text-center text-zinc-400 space-y-3 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-blue-400" />
            <p className="text-sm">Сканирование профилей браузеров и подсчет кэшей...</p>
          </div>
        ) : browsers.length === 0 ? (
          <div className="p-16 text-center text-zinc-400 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
            <ShieldCheck className="w-10 h-10 mx-auto text-zinc-600 mb-2" />
            <p className="text-base font-semibold text-white">Кэши браузеров чисты</p>
            <p className="text-xs text-zinc-400 mt-1">В системе не обнаружено объемных кэшей веб-браузеров.</p>
          </div>
        ) : (
          browsers.map((browser) => {
            const browserPaths = browser.paths.map(p => p.path)
            const allSelected = browserPaths.every(p => selectedPaths.has(p))
            const someSelected = browserPaths.some(p => selectedPaths.has(p))

            return (
              <div key={browser.id} className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-800/60">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      ref={el => {
                        if (el) el.indeterminate = someSelected && !allSelected
                      }}
                      onChange={() => toggleSelectBrowser(browser)}
                      className="w-4 h-4 rounded text-blue-500 bg-zinc-800 border-zinc-700 cursor-pointer"
                    />

                    <div className="w-9 h-9 rounded-xl bg-zinc-800/90 flex items-center justify-center">
                      {getBrowserIcon(browser.iconName)}
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-white">{browser.browserName}</h3>
                      <p className="text-[11px] text-zinc-400">{browser.paths.length} категории кэшей</p>
                    </div>
                  </div>

                  <span className="text-sm font-bold text-white font-mono">
                    {formatBytes(browser.totalSizeBytes)}
                  </span>
                </div>

                {/* Sub-paths */}
                <div className="space-y-1.5 pl-9">
                  {browser.paths.map((p, idx) => {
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
        title="Очистка кэшей браузеров"
        description="Выбранные временные файлы и кэши браузеров будут безопасно перемещены в Корзину. Профили, пароли, закладки и история посещений затронуты НЕ будут."
        totalBytes={totalSelectedBytes}
        itemCount={selectedPaths.size}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowConfirm(false)}
        isDeleting={deleting}
      />
    </div>
  )
}
