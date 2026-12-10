import React, { useState, useEffect } from 'react'
import { PieChart, RefreshCw, CheckCircle2, ShieldCheck, ShieldAlert, Trash2, ArrowRight, Sparkles, Clock, Code2, Smartphone, Mail, FileText, Zap, HardDrive, FolderOpen } from 'lucide-react'
import { StorageBreakdown, StorageCategoryItem } from '../../types'
import { formatBytes } from '../utils/format'
import { TabType } from './Sidebar'
import { ConfirmModal } from './ConfirmModal'

interface WhereSpaceWentProps {
  onNavigate: (tab: TabType) => void
}

export const WhereSpaceWentView: React.FC<WhereSpaceWentProps> = ({ onNavigate }) => {
  const [data, setData] = useState<StorageBreakdown | null>(null)
  const [loading, setLoading] = useState(true)
  const [deletingCategory, setDeletingCategory] = useState<StorageCategoryItem | null>(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const loadBreakdown = async () => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const res = await window.electronAPI.getStorageBreakdown()
        setData(res)
      }
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadBreakdown()
  }, [])

  const handleCleanCategory = async () => {
    if (!deletingCategory) return
    setActionLoading(true)
    try {
      if (deletingCategory.id === 'snapshots') {
        // Delete APFS snapshots
        const snapshots = await window.electronAPI.listSnapshots()
        for (const s of snapshots) {
          await window.electronAPI.deleteSnapshot(s.date)
        }
        setSuccessMessage('Локальные снимки Time Machine успешно удалены!')
      } else {
        const res = await window.electronAPI.cleanItems(deletingCategory.paths, false)
        setSuccessMessage(`Очищено ${formatBytes(res.freedBytes)} в категории "${deletingCategory.name}"!`)
      }
      setDeletingCategory(null)
      await loadBreakdown()
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setActionLoading(false)
    }
  }

  const getCategoryIcon = (iconName: string) => {
    switch (iconName) {
      case 'Clock': return <Clock className="w-5 h-5 text-purple-400" />
      case 'Sparkles': return <Sparkles className="w-5 h-5 text-emerald-400" />
      case 'Code2': return <Code2 className="w-5 h-5 text-blue-400" />
      case 'Container': return <HardDrive className="w-5 h-5 text-sky-400" />
      case 'PackageCheck': return <Code2 className="w-5 h-5 text-amber-400" />
      case 'Smartphone': return <Smartphone className="w-5 h-5 text-sky-400" />
      case 'Mail': return <Mail className="w-5 h-5 text-indigo-400" />
      case 'FileText': return <FileText className="w-5 h-5 text-teal-400" />
      case 'Zap': return <Zap className="w-5 h-5 text-amber-400" />
      default: return <ShieldAlert className="w-5 h-5 text-zinc-400" />
    }
  }

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <PieChart className="w-6 h-6 text-indigo-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">Куда делось место?</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Детальная расшифровка «Системных данных» (System Data) и скрытых файлов macOS
          </p>
        </div>
        <button
          onClick={loadBreakdown}
          disabled={loading || actionLoading}
          className="px-3.5 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 transition flex items-center gap-2 text-xs font-medium border border-zinc-700/60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Пересчитать</span>
        </button>
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Main Insight Hero Card */}
      {data && (
        <div className="bg-gradient-to-br from-indigo-950/40 via-zinc-900/80 to-zinc-900 border border-indigo-500/20 rounded-3xl p-6 shadow-xl space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-indigo-400 uppercase tracking-wider">
                  Анализ APFS Контейнера
                </span>
                {data.isAPFS && (
                  <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-medium">
                    <ShieldCheck className="w-3 h-3" />
                    APFS Volume Roles
                  </span>
                )}
              </div>
              <div className="text-2xl font-black text-white mt-1">
                Занято {formatBytes(data.usedDiskBytes)} из {formatBytes(data.totalDiskBytes)}
              </div>
              <p className="text-xs text-zinc-300 mt-1 max-w-2xl leading-relaxed">
                Система macOS (SSV) занимает фиксированные <strong className="text-indigo-300 font-semibold">{formatBytes(data.systemVolumeBytes || 0)}</strong>.
                Пользовательский том данных (Data Volume) содержит <strong className="text-blue-300 font-semibold">{formatBytes(data.dataVolumeBytes || 0)}</strong> (файлы, программы и кэши).
              </p>
            </div>

            {/* APFS Quick Volumes Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-zinc-950/60 border border-zinc-800 rounded-2xl p-3 flex-shrink-0">
              <div className="text-center px-1.5">
                <div className="text-[11px] text-zinc-400">Система (SSV)</div>
                <div className="text-sm font-bold text-indigo-400 font-mono mt-0.5">{formatBytes(data.systemVolumeBytes || 0)}</div>
                <div className="text-[9px] text-zinc-500">Запечатано</div>
              </div>
              <button
                onClick={() => onNavigate('data-analyzer')}
                className="text-center px-1.5 border-l border-zinc-800 hover:bg-blue-500/10 rounded-lg transition group cursor-pointer p-1"
                title="Перейти к детальному разбору тома Data"
              >
                <div className="text-[11px] text-zinc-400 group-hover:text-blue-300">Том Data ↗</div>
                <div className="text-sm font-bold text-blue-400 font-mono mt-0.5">{formatBytes(data.dataVolumeBytes || 0)}</div>
                <div className="text-[9px] text-zinc-500 group-hover:text-blue-400">Детальный разбор</div>
              </button>
              <div className="text-center px-1.5 border-l border-zinc-800">
                <div className="text-[11px] text-zinc-400">Память VM</div>
                <div className="text-sm font-bold text-amber-400 font-mono mt-0.5">{formatBytes(data.vmVolumeBytes || 0)}</div>
                <div className="text-[9px] text-zinc-500">Swap / Sleep</div>
              </div>
              <div className="text-center px-1.5 border-l border-zinc-800">
                <div className="text-[11px] text-zinc-400">Служебные</div>
                <div className="text-sm font-bold text-purple-400 font-mono mt-0.5">{formatBytes(data.otherVolumesBytes || 0)}</div>
                <div className="text-[9px] text-zinc-500">Preboot/Rec</div>
              </div>
            </div>
          </div>

          {/* Stacked Distribution Bar */}
          <div className="space-y-1.5 pt-1">
            <div className="w-full h-4 bg-zinc-800/90 rounded-full overflow-hidden flex p-0.5 border border-zinc-700/50">
              {/* System SSV */}
              <div
                title={`Система macOS (SSV): ${formatBytes(data.systemVolumeBytes || 0)}`}
                style={{ width: `${Math.max(1.5, Math.round(((data.systemVolumeBytes || 0) / data.totalDiskBytes) * 100))}%` }}
                className="h-full bg-indigo-500 transition-all duration-500"
              />
              {/* User Data */}
              <div
                title={`Том данных (Data): ${formatBytes(data.dataVolumeBytes || 0)}`}
                style={{ width: `${Math.max(2, Math.round(((data.dataVolumeBytes || 0) / data.totalDiskBytes) * 100))}%` }}
                className="h-full bg-blue-500 transition-all duration-500"
              />
              {/* VM / Swap & Services */}
              <div
                title={`VM и служебные разделы: ${formatBytes((data.vmVolumeBytes || 0) + (data.otherVolumesBytes || 0))}`}
                style={{ width: `${Math.max(1, Math.round((((data.vmVolumeBytes || 0) + (data.otherVolumesBytes || 0)) / data.totalDiskBytes) * 100))}%` }}
                className="h-full bg-amber-500 transition-all duration-500"
              />
              {/* Free Space */}
              <div
                title={`Свободно: ${formatBytes(data.freeDiskBytes)}`}
                style={{ width: `${Math.max(2, Math.round((data.freeDiskBytes / data.totalDiskBytes) * 100))}%` }}
                className="h-full bg-emerald-500/80 rounded-r-full transition-all duration-500"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between text-[11px] text-zinc-400 gap-y-1 pt-0.5">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-500 inline-block" />
                <span>Система SSV ({formatBytes(data.systemVolumeBytes || 0)})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
                <span>Том данных ({formatBytes(data.dataVolumeBytes || 0)})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                <span>VM & Служебные ({formatBytes((data.vmVolumeBytes || 0) + (data.otherVolumesBytes || 0))})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                <span>Свободно ({formatBytes(data.freeDiskBytes)})</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Categories Breakdown List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-semibold text-white">Детализация категорий скрытых данных</h3>
          <span className="text-xs text-zinc-400">Отсортировано по размеру</span>
        </div>

        {loading ? (
          <div className="p-16 text-center text-zinc-400 space-y-3 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-indigo-400" />
            <p className="text-sm">Глубокое сканирование и расчет категорий System Data...</p>
          </div>
        ) : !data || data.categories.length === 0 ? (
          <div className="p-16 text-center text-zinc-400 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
            <ShieldCheck className="w-8 h-8 mx-auto text-zinc-600 mb-2" />
            <p className="text-base font-semibold text-white">Категории не определены</p>
          </div>
        ) : (
          <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden divide-y divide-zinc-800/60">
            {data.categories.map((cat) => (
              <div
                key={cat.id}
                className="p-4 flex items-center justify-between hover:bg-zinc-800/40 transition gap-4"
              >
                <div className="flex items-center gap-3.5 flex-1 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-zinc-800 flex items-center justify-center flex-shrink-0">
                    {getCategoryIcon(cat.iconName)}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-white truncate">{cat.name}</span>
                      {cat.riskLevel === 'safe' && (
                        <span className="text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded font-medium">
                          Безопасно к очистке
                        </span>
                      )}
                      {cat.riskLevel === 'review' && (
                        <span className="text-[9px] bg-amber-500/10 text-amber-300 border border-amber-500/20 px-2 py-0.5 rounded font-medium">
                          Требует проверки
                        </span>
                      )}
                      {cat.riskLevel === 'protected' && (
                        <span className="text-[9px] bg-zinc-800 text-zinc-400 border border-zinc-700 px-2 py-0.5 rounded font-medium">
                          Защищено macOS
                        </span>
                      )}
                    </div>
                    <p className="text-zinc-400 text-xs mt-0.5">{cat.description}</p>
                    <p className="text-zinc-500 font-mono text-[10px] truncate max-w-md mt-0.5">{cat.paths.join(' • ')}</p>
                  </div>
                </div>

                <div className="flex items-center gap-4 flex-shrink-0">
                  <div className="text-right">
                    <div className="text-sm font-bold text-white font-mono">{formatBytes(cat.sizeBytes)}</div>
                    <div className="text-[10px] text-zinc-400 font-mono">~{cat.percentageOfUsed}% занятого диска</div>
                  </div>

                  <div className="flex items-center gap-2">
                    {cat.tabTarget && (
                      <button
                        onClick={() => onNavigate(cat.tabTarget as TabType)}
                        className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium border border-zinc-700/60 transition flex items-center gap-1.5"
                      >
                        <span>В модуль</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {cat.canClean && (
                      <button
                        onClick={() => setDeletingCategory(cat)}
                        className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-xs font-medium border border-rose-500/30 transition flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Очистить</span>
                      </button>
                    )}

                    {cat.paths[0] && cat.paths[0] !== '/' && (
                      <button
                        title="Показать в Finder"
                        onClick={() => window.electronAPI.revealInFinder(cat.paths[0])}
                        className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                      >
                        <FolderOpen className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {deletingCategory && (
        <ConfirmModal
          isOpen={true}
          title={`Очистка категории "${deletingCategory.name}"`}
          description={
            deletingCategory.riskLevel === 'safe'
              ? `Файлы кэшей и временных данных (${formatBytes(deletingCategory.sizeBytes)}) будут безопасно перемещены в Корзину.`
              : `Внимание: данная категория может содержать важные данные пользователя (${formatBytes(deletingCategory.sizeBytes)}). Вы уверены, что хотите выполнить очистку?`
          }
          totalBytes={deletingCategory.sizeBytes}
          itemCount={1}
          onConfirm={handleCleanCategory}
          onCancel={() => setDeletingCategory(null)}
          isDeleting={actionLoading}
        />
      )}
    </div>
  )
}
