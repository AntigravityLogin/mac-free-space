import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react'
import { Sidebar, TabType, ALL_NAV_ITEMS } from './components/Sidebar'
import { Dashboard } from './components/Dashboard'
import { FullDiskAccessBanner } from './components/FullDiskAccessBanner'
import { ErrorBoundary } from './components/ErrorBoundary'

// Heavy views load on demand: initial bundle stays small, tabs open slightly
// slower first time but the app starts much faster.
const MemoryView = lazy(() => import('./components/MemoryView').then((m) => ({ default: m.MemoryView })))
const WhereSpaceWentView = lazy(() => import('./components/WhereSpaceWentView').then((m) => ({ default: m.WhereSpaceWentView })))
const DataAnalyzerView = lazy(() => import('./components/DataAnalyzerView').then((m) => ({ default: m.DataAnalyzerView })))
const ApplicationsView = lazy(() => import('./components/ApplicationsView').then((m) => ({ default: m.ApplicationsView })))
const UninstallerView = lazy(() => import('./components/UninstallerView').then((m) => ({ default: m.UninstallerView })))
const OrphanedCleanView = lazy(() => import('./components/OrphanedCleanView').then((m) => ({ default: m.OrphanedCleanView })))
const SimilarPhotosView = lazy(() => import('./components/SimilarPhotosView').then((m) => ({ default: m.SimilarPhotosView })))
const DownloadsView = lazy(() => import('./components/DownloadsView').then((m) => ({ default: m.DownloadsView })))
const BrowsersCleanView = lazy(() => import('./components/BrowsersCleanView').then((m) => ({ default: m.BrowsersCleanView })))
const MessengersView = lazy(() => import('./components/MessengersView').then((m) => ({ default: m.MessengersView })))
const MobileSyncView = lazy(() => import('./components/MobileSyncView').then((m) => ({ default: m.MobileSyncView })))
const SmartCleanView = lazy(() => import('./components/SmartCleanView').then((m) => ({ default: m.SmartCleanView })))
const DevCleanView = lazy(() => import('./components/DevCleanView').then((m) => ({ default: m.DevCleanView })))
const LargeFilesView = lazy(() => import('./components/LargeFilesView').then((m) => ({ default: m.LargeFilesView })))
const DuplicatesView = lazy(() => import('./components/DuplicatesView').then((m) => ({ default: m.DuplicatesView })))
const StartupManagerView = lazy(() => import('./components/StartupManagerView').then((m) => ({ default: m.StartupManagerView })))
const TimeMachineView = lazy(() => import('./components/TimeMachineView').then((m) => ({ default: m.TimeMachineView })))
const LogView = lazy(() => import('./components/LogView').then((m) => ({ default: m.LogView })))

const VALID_TABS = new Set<string>(ALL_NAV_ITEMS.map((i) => i.id))

function TabFallback() {
  return (
    <div className="p-12 text-center text-zinc-400">
      <p className="text-sm">Загрузка раздела…</p>
    </div>
  )
}

export default function App() {
  const [currentTab, setCurrentTab] = useState<TabType>('dashboard')
  const [isLightTheme, setIsLightTheme] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteQuery, setPaletteQuery] = useState('')
  const [paletteIndex, setPaletteIndex] = useState(0)
  const paletteInputRef = useRef<HTMLInputElement>(null)

  // Load theme preference from localStorage
  useEffect(() => {
    const savedTheme = localStorage.getItem('theme')
    const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches
    const shouldUseLight = savedTheme === 'light' || (!savedTheme && prefersLight)
    setIsLightTheme(shouldUseLight)
    document.documentElement.classList.toggle('light', shouldUseLight)
  }, [])

  const toggleTheme = () => {
    const newTheme = !isLightTheme
    setIsLightTheme(newTheme)
    document.documentElement.classList.toggle('light', newTheme)
    localStorage.setItem('theme', newTheme ? 'light' : 'dark')
    window.electronAPI?.log?.('info', 'ui', `Theme changed to: ${newTheme ? 'light' : 'dark'}`)
  }

  const handleSelectTab = useCallback((tab: TabType) => {
    setCurrentTab(tab)
    window.electronAPI?.log?.('info', 'ui', `Переход во вкладку: ${tab}`)
  }, [])

  // Tray menu -> renderer navigation ("Быстрая очистка кэшей")
  useEffect(() => {
    if (!window.electronAPI?.onNavigateTab) return
    const unsubscribe = window.electronAPI.onNavigateTab((tab: string) => {
      if (VALID_TABS.has(tab)) setCurrentTab(tab as TabType)
    })
    return unsubscribe
  }, [])

  const paletteResults = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase()
    if (!q) return ALL_NAV_ITEMS
    return ALL_NAV_ITEMS.filter((i) => i.label.toLowerCase().includes(q) || i.id.includes(q))
  }, [paletteQuery])

  useEffect(() => {
    setPaletteIndex(0)
  }, [paletteQuery, paletteOpen])

  // ⌘K / Ctrl+K command palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((open) => !open)
        setPaletteQuery('')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (paletteOpen) paletteInputRef.current?.focus()
  }, [paletteOpen])

  const runPaletteKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setPaletteOpen(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setPaletteIndex((idx) => Math.min(idx + 1, paletteResults.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setPaletteIndex((idx) => Math.max(idx - 1, 0))
    } else if (e.key === 'Enter') {
      const item = paletteResults[paletteIndex]
      if (item) {
        handleSelectTab(item.id)
        setPaletteOpen(false)
      }
    }
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--mac-bg)] text-[var(--mac-text)] font-sans">
      {/* Sidebar Navigation */}
      <Sidebar currentTab={currentTab} onSelectTab={handleSelectTab} isLightTheme={isLightTheme} onToggleTheme={toggleTheme} />

      {/* ⌘K Command Palette */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-24"
          onClick={() => setPaletteOpen(false)}
          role="dialog"
          aria-label="Быстрый поиск раздела"
        >
          <div
            className="w-full max-w-lg bg-zinc-900 border border-zinc-700/60 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              ref={paletteInputRef}
              value={paletteQuery}
              onChange={(e) => setPaletteQuery(e.target.value)}
              onKeyDown={runPaletteKey}
              placeholder="Найти раздел… (↑↓ + Enter)"
              className="w-full px-4 py-3 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 outline-none border-b border-zinc-800"
            />
            <div className="max-h-80 overflow-y-auto py-1">
              {paletteResults.length === 0 ? (
                <p className="px-4 py-3 text-xs text-zinc-500">Ничего не найдено</p>
              ) : (
                paletteResults.map((item, idx) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      handleSelectTab(item.id)
                      setPaletteOpen(false)
                    }}
                    onMouseEnter={() => setPaletteIndex(idx)}
                    className={`w-full text-left px-4 py-2 text-sm transition ${
                      idx === paletteIndex ? 'bg-blue-600/25 text-blue-200' : 'text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 h-full overflow-y-auto bg-gradient-to-b from-[var(--mac-card)]/50 to-[var(--mac-bg)] pt-8">
        {/* Top Window Drag Strip */}
        <div className="fixed top-0 left-64 right-0 h-8 drag-region pointer-events-none z-10" />

        {/* Global Full Disk Access Banner */}
        <FullDiskAccessBanner />

        <ErrorBoundary key={currentTab}>
          <Suspense fallback={<TabFallback />}>
            {currentTab === 'dashboard' && <Dashboard onNavigate={handleSelectTab} />}
            {currentTab === 'memory' && <MemoryView />}
            {currentTab === 'where-space-went' && <WhereSpaceWentView onNavigate={handleSelectTab} />}
            {currentTab === 'data-analyzer' && <DataAnalyzerView />}
            {currentTab === 'applications' && <ApplicationsView />}
            {currentTab === 'uninstaller' && <UninstallerView />}
            {currentTab === 'orphaned' && <OrphanedCleanView />}
            {currentTab === 'similar-photos' && <SimilarPhotosView />}
            {currentTab === 'downloads' && <DownloadsView />}
            {currentTab === 'browsers' && <BrowsersCleanView />}
            {currentTab === 'messengers' && <MessengersView />}
            {currentTab === 'smart-clean' && <SmartCleanView />}
            {currentTab === 'mobilesync' && <MobileSyncView />}
            {currentTab === 'dev-clean' && <DevCleanView />}
            {currentTab === 'large-files' && <LargeFilesView />}
            {currentTab === 'duplicates' && <DuplicatesView />}
            {currentTab === 'startup' && <StartupManagerView />}
            {currentTab === 'system' && <TimeMachineView />}
            {currentTab === 'log' && <LogView />}
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  )
}
