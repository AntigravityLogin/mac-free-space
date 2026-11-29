import { useState, useEffect } from 'react'
import { Sidebar, TabType } from './components/Sidebar'
import { Dashboard } from './components/Dashboard'
import { MemoryView } from './components/MemoryView'
import { WhereSpaceWentView } from './components/WhereSpaceWentView'
import { DataAnalyzerView } from './components/DataAnalyzerView'
import { ApplicationsView } from './components/ApplicationsView'
import { UninstallerView } from './components/UninstallerView'
import { OrphanedCleanView } from './components/OrphanedCleanView'
import { SimilarPhotosView } from './components/SimilarPhotosView'
import { DownloadsView } from './components/DownloadsView'
import { BrowsersCleanView } from './components/BrowsersCleanView'
import { MessengersView } from './components/MessengersView'
import { MobileSyncView } from './components/MobileSyncView'
import { SmartCleanView } from './components/SmartCleanView'
import { DevCleanView } from './components/DevCleanView'
import { LargeFilesView } from './components/LargeFilesView'
import { DuplicatesView } from './components/DuplicatesView'
import { StartupManagerView } from './components/StartupManagerView'
import { TimeMachineView } from './components/TimeMachineView'
import { LogView } from './components/LogView'
import { FullDiskAccessBanner } from './components/FullDiskAccessBanner'

export default function App() {
  const [currentTab, setCurrentTab] = useState<TabType>('dashboard')
  const [isLightTheme, setIsLightTheme] = useState(false)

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
    if ((window as any).electronAPI?.log) {
      (window as any).electronAPI.log('info', 'ui', `Theme changed to: ${newTheme ? 'light' : 'dark'}`)
    }
  }

  const handleSelectTab = (tab: TabType) => {
    setCurrentTab(tab)
    if ((window as any).electronAPI?.log) {
      (window as any).electronAPI.log('info', 'ui', `Переход во вкладку: ${tab}`)
    }
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--mac-bg)] text-[var(--mac-text)] font-sans">
      {/* Sidebar Navigation */}
      <Sidebar currentTab={currentTab} onSelectTab={handleSelectTab} isLightTheme={isLightTheme} onToggleTheme={toggleTheme} />

      {/* Main Content Area */}
      <main className="flex-1 h-full overflow-y-auto bg-gradient-to-b from-[var(--mac-card)]/50 to-[var(--mac-bg)] pt-8">
        {/* Top Window Drag Strip */}
        <div className="fixed top-0 left-64 right-0 h-8 drag-region pointer-events-none z-10" />

        {/* Global Full Disk Access Banner */}
        <FullDiskAccessBanner />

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
      </main>
    </div>
  )
}

