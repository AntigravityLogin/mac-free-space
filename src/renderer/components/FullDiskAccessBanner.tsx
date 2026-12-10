import React, { useState, useEffect } from 'react'
import { ShieldAlert, ShieldCheck, ExternalLink, RefreshCw, ChevronDown, ChevronUp, Lock } from 'lucide-react'
import { FullDiskAccessStatus } from '../../types'

interface Props {
  onPermissionChange?: (hasAccess: boolean) => void
  compact?: boolean
}

export const FullDiskAccessBanner: React.FC<Props> = ({ onPermissionChange, compact = false }) => {
  const [status, setStatus] = useState<FullDiskAccessStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const [justChecked, setJustChecked] = useState(false)

  const checkFDA = async () => {
    setLoading(true)
    try {
      if (window.electronAPI?.checkPermissions) {
        const res: FullDiskAccessStatus = await window.electronAPI.checkPermissions()
        setStatus(res)
        onPermissionChange?.(res.hasFullDiskAccess)
        setJustChecked(true)
        setTimeout(() => setJustChecked(false), 2500)
      }
    } catch (err) {
      window.electronAPI?.log?.('error', 'ui', 'Failed to check FDA permissions:' + ': ' + String(err))
    } finally {
      setLoading(false)
    }
  }

  const handleOpenSettings = async () => {
    try {
      if (window.electronAPI?.openPrivacySettings) {
        await window.electronAPI.openPrivacySettings()
      }
    } catch (err) {
      window.electronAPI?.log?.('error', 'ui', 'Failed to open privacy settings:' + ': ' + String(err))
    }
  }

  useEffect(() => {
    checkFDA()
    // Periodic check every 15s in case user granted permissions in Settings
    const interval = setInterval(checkFDA, 15000)
    return () => clearInterval(interval)
  }, [])

  if (!status) return null

  // If Full Disk Access is granted
  if (status.hasFullDiskAccess) {
    if (compact) {
      return (
        <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-950/40 border border-emerald-800/40 rounded-full text-emerald-300 text-xs font-medium">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Full Disk Access активен</span>
        </div>
      )
    }

    return (
      <div className="mx-6 mb-6 px-4 py-2.5 bg-emerald-950/30 border border-emerald-800/40 rounded-xl flex items-center justify-between text-xs text-emerald-200">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 bg-emerald-900/50 rounded-lg text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <span className="font-semibold text-emerald-300">Полный доступ к диску активен (TCC)</span>
            <p className="text-emerald-400/80 text-[11px]">
              Приложение имеет доступ ко всем каталогам macOS (`/Users`, `~/Library`, `/System/Volumes/Data`).
            </p>
          </div>
        </div>
        <button
          onClick={checkFDA}
          disabled={loading}
          className="flex items-center gap-1 px-2.5 py-1 bg-emerald-900/40 hover:bg-emerald-900/60 border border-emerald-700/40 rounded-lg text-emerald-300 text-[11px] transition"
          title="Проверить статус снова"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Обновить</span>
        </button>
      </div>
    )
  }

  // If Full Disk Access is NOT granted (Warning state)
  if (compact) {
    return (
      <button
        onClick={handleOpenSettings}
        className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-950/60 hover:bg-amber-900/60 border border-amber-600/50 rounded-full text-amber-300 text-xs font-medium transition animate-pulse"
        title="Нажмите, чтобы выдать Full Disk Access в настройках macOS"
      >
        <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
        <span>Ограниченный доступ (TCC)</span>
      </button>
    )
  }

  return (
    <div className="mx-6 mb-6 p-4 bg-gradient-to-r from-amber-950/40 via-red-950/30 to-zinc-900/60 border border-amber-600/50 rounded-2xl shadow-xl backdrop-blur-md">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400 mt-0.5">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-amber-200">
                Требуется полный доступ к диску (Full Disk Access)
              </h3>
              <span className="px-2 py-0.5 bg-red-950 border border-red-800 text-red-300 text-[10px] font-semibold rounded-full uppercase tracking-wider">
                Критично для анализа
              </span>
            </div>
            <p className="text-xs text-zinc-300 mt-1 max-w-2xl leading-relaxed">
              macOS защищает пользовательские папки (<code className="text-amber-300 font-mono">/Users</code>, <code className="text-amber-300 font-mono">~/Library</code>, <code className="text-amber-300 font-mono">~/Documents</code>, контейнеры приложений и системные каталоги).
              Без этого разрешения сканер видит только малую часть файлов (около 14 ГБ вместо реальных 168+ ГБ).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleOpenSettings}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white text-xs font-semibold rounded-xl shadow-md shadow-amber-900/30 transition transform active:scale-95"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Открыть настройки macOS</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </button>

          <button
            onClick={checkFDA}
            disabled={loading}
            className="flex items-center gap-1 px-3 py-2 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-medium rounded-xl transition"
            title="Проверить статус повторно"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            <span>{justChecked ? 'Проверено' : 'Проверить снова'}</span>
          </button>
        </div>
      </div>

      {/* Expandable step-by-step guide */}
      <div className="mt-3 pt-3 border-t border-amber-500/20">
        <button
          onClick={() => setShowGuide(!showGuide)}
          className="flex items-center gap-1.5 text-xs text-amber-400 hover:text-amber-300 font-medium transition"
        >
          <span>Как выдать разрешение в macOS (3 простых шага)</span>
          {showGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {showGuide && (
          <div className="mt-3 p-3 bg-black/40 border border-zinc-800 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-zinc-300">
            <div className="flex items-start gap-2.5">
              <div className="flex-shrink-0 w-5 h-5 bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded-full flex items-center justify-center font-bold text-[11px]">
                1
              </div>
              <p>
                Нажмите кнопку <strong className="text-zinc-100">«Открыть настройки macOS»</strong> (откроется раздел <em>Конфиденциальность и безопасность $\to$ Полный доступ к диску</em>).
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="flex-shrink-0 w-5 h-5 bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded-full flex items-center justify-center font-bold text-[11px]">
                2
              </div>
              <p>
                Найдите в списке <strong className="text-zinc-100">MacFreeSpace</strong> (или Terminal/Cursor в режиме разработки) и переведите переключатель в положение <strong className="text-emerald-400">ВКЛ</strong>.
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="flex-shrink-0 w-5 h-5 bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded-full flex items-center justify-center font-bold text-[11px]">
                3
              </div>
              <p>
                Вернитесь в это окно и нажмите <strong className="text-zinc-100">«Проверить снова»</strong>. Все 168+ ГБ диска сразу станут доступны для анализа!
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
