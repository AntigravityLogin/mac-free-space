import React, { useEffect, useState } from 'react'
import {
  HardDrive,
  Sparkles,
  Code2,
  FileArchive,
  Copy,
  LayoutGrid,
  Ghost,
  Smartphone,
  Rocket,
  Image,
  Download,
  Globe,
  Send,
  PieChart,
  Terminal,
  Layers,
  Activity,
  Sun,
  Moon,
  Trash2
} from 'lucide-react'

export type TabType =
  | 'dashboard'
  | 'memory'
  | 'where-space-went'
  | 'data-analyzer'
  | 'applications'
  | 'uninstaller'
  | 'orphaned'
  | 'similar-photos'
  | 'downloads'
  | 'browsers'
  | 'messengers'
  | 'smart-clean'
  | 'mobilesync'
  | 'dev-clean'
  | 'large-files'
  | 'duplicates'
  | 'startup'
  | 'system'
  | 'log'

interface SidebarProps {
  currentTab: TabType
  onSelectTab: (tab: TabType) => void
  isLightTheme: boolean
  onToggleTheme: () => void
}

export interface NavItemDef {
  id: TabType
  label: string
  icon: React.ComponentType<{ className?: string }>
}

export const NAV_GROUPS: Array<{ title: string; items: NavItemDef[] }> = [
  {
    title: 'Обзор',
    items: [
      { id: 'dashboard', label: 'Обзор системы', icon: HardDrive },
      { id: 'memory', label: 'Память & Утечки (RAM)', icon: Activity },
      { id: 'where-space-went', label: 'Куда делось место?', icon: PieChart },
      { id: 'data-analyzer', label: 'Разбор тома Data', icon: Layers },
    ],
  },
  {
    title: 'Очистка',
    items: [
      { id: 'smart-clean', label: 'Умная очистка', icon: Sparkles },
      { id: 'orphaned', label: 'Остатки программ', icon: Ghost },
      { id: 'downloads', label: 'Загрузки (.dmg/.pkg)', icon: Download },
      { id: 'browsers', label: 'Браузеры', icon: Globe },
      { id: 'messengers', label: 'Мессенджеры', icon: Send },
      { id: 'dev-clean', label: 'Для разработчиков', icon: Code2 },
      { id: 'mobilesync', label: 'Бэкапы iOS', icon: Smartphone },
    ],
  },
  {
    title: 'Приложения и файлы',
    items: [
      { id: 'applications', label: 'Программы', icon: LayoutGrid },
      { id: 'uninstaller', label: 'Uninstaller Pro', icon: Trash2 },
      { id: 'large-files', label: 'Большие файлы', icon: FileArchive },
      { id: 'duplicates', label: 'Поиск дубликатов', icon: Copy },
      { id: 'similar-photos', label: 'Похожие фото', icon: Image },
    ],
  },
  {
    title: 'Система',
    items: [
      { id: 'startup', label: 'Автозагрузка', icon: Rocket },
      { id: 'system', label: 'DNS & Time Machine', icon: Globe },
      { id: 'log', label: 'Журнал событий (Log)', icon: Terminal },
    ],
  },
]

export const ALL_NAV_ITEMS: NavItemDef[] = NAV_GROUPS.flatMap((g) => g.items)

export const Sidebar: React.FC<SidebarProps> = ({ currentTab, onSelectTab, isLightTheme, onToggleTheme }) => {
  const [appVersion, setAppVersion] = useState('')
  useEffect(() => {
    let cancelled = false
    window.electronAPI
      ?.getAppVersion?.()
      .then((v: string) => {
        if (!cancelled && typeof v === 'string') setAppVersion(v)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])


  return (
    <aside className="w-64 bg-[var(--mac-card)]/80 backdrop-blur-xl border-r border-[var(--mac-border)]/80 flex flex-col justify-between p-3 select-none">
      <div>
        {/* Window Drag Handle Area */}
        <div className="h-10 drag-region" />

        {/* Brand / Logo */}
        <div className="px-3 mb-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20 text-white font-bold text-sm">
            M
          </div>
          <div>
            <h1 className="text-sm font-semibold text-[var(--mac-text)] tracking-tight">MacFreeSpace</h1>
            <p className="text-[11px] text-[var(--mac-muted)]">{appVersion ? `v${appVersion} • ` : ''}macOS Utility</p>
          </div>

        </div>

        {/* Navigation Items */}
        <nav className="max-h-[calc(100vh-160px)] overflow-y-auto pr-1" aria-label="Разделы приложения">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="mb-3">
              <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--mac-muted)]">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon
                  const active = currentTab === item.id
                  const isHighlight = item.id === 'where-space-went'
                  return (
                    <button
                      key={item.id}
                      onClick={() => onSelectTab(item.id)}
                      tabIndex={0}
                      aria-current={active ? 'page' : undefined}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectTab(item.id); }}}
                      className={`w-full flex items-center gap-3 px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-150 focus-visible:outline-[var(--mac-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 ${
                        active
                          ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                          : isHighlight
                          ? 'text-indigo-300 hover:text-white hover:bg-indigo-950/40 border border-indigo-500/20 bg-indigo-950/20'
                          : 'text-[var(--mac-muted)] hover:text-[var(--mac-text)] hover:bg-[var(--mac-hover)] border border-transparent'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-blue-400' : isHighlight ? 'text-indigo-400' : 'text-[var(--mac-muted)]'}`} />
                      <span>{item.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          <p className="px-3 py-2 text-[10px] text-[var(--mac-muted)]">⌘K — быстрый поиск раздела</p>
        </nav>
      </div>

      {/* Footer Info & Theme Toggle */}
      <div className="px-3 py-2 text-[11px] text-[var(--mac-muted)] border-t border-[var(--mac-border)]/60 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span>Безопасный режим</span>
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
        </div>
        <button
          onClick={onToggleTheme}
          className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--mac-muted)] hover:text-[var(--mac-text)] hover:bg-[var(--mac-hover)] transition-all duration-150 focus-visible:outline-[var(--mac-accent)] focus-visible:outline-2 focus-visible:outline-offset-2"
          title={isLightTheme ? 'Переключить на тёмную тему' : 'Переключить на светлую тему'}
          aria-label={isLightTheme ? 'Switch to dark theme' : 'Switch to light theme'}
        >
          {isLightTheme ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          <span>{isLightTheme ? 'Тёмная тема' : 'Светлая тема'}</span>
        </button>
      </div>
    </aside>
  )
}
