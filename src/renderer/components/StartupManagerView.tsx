import React, { useState, useEffect } from 'react'
import { Rocket, Search, ExternalLink, RefreshCw, CheckCircle2, ShieldCheck, Power, Trash2 } from 'lucide-react'
import { StartupItem } from '../../types'
import { ConfirmModal } from './ConfirmModal'

export const StartupManagerView: React.FC = () => {
  const [items, setItems] = useState<StartupItem[]>([])
  const [searchTerm, setSearchTerm] = useState('')
  const [loading, setLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const [itemToDelete, setItemToDelete] = useState<StartupItem | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const scan = async () => {
    setLoading(true)
    setSuccessMessage(null)
    try {
      if (window.electronAPI) {
        const data = await window.electronAPI.scanStartupItems()
        setItems(data)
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

  const handleToggle = async (item: StartupItem) => {
    setActionLoading(true)
    try {
      const res = await window.electronAPI.toggleStartupItem(item.path)
      if (res.success) {
        setSuccessMessage(`Статус автозапуска для "${item.name}" успешно изменен!`)
        await scan()
      }
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setActionLoading(false)
    }
  }

  const handleStop = async (item: StartupItem) => {
    setActionLoading(true)
    try {
      const res = await window.electronAPI.stopStartupItem(item.path, item.label)
      if (res.success) {
        setSuccessMessage(`Служба "${item.name}" успешно остановлена!`)
        await scan()
      } else {
        setSuccessMessage(`Не удалось остановить службу: ${res.error || 'Неизвестная ошибка'}`)
      }
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setActionLoading(false)
    }
  }

  const handleStart = async (item: StartupItem) => {
    setActionLoading(true)
    try {
      const res = await window.electronAPI.startStartupItem(item.path)
      if (res.success) {
        setSuccessMessage(`Служба "${item.name}" успешно запущена!`)
        await scan()
      } else {
        setSuccessMessage(`Не удалось запустить службу: ${res.error || 'Неизвестная ошибка'}`)
      }
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setActionLoading(false)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!itemToDelete) return
    setActionLoading(true)
    try {
      await window.electronAPI.cleanItems([itemToDelete.path], false)
      setSuccessMessage(`Служба автозапуска "${itemToDelete.name}" удалена!`)
      setItemToDelete(null)
      await scan()
    } catch (e) {
      window.electronAPI?.log?.('error', 'ui', String(e))
    } finally {
      setActionLoading(false)
    }
  }

  const filteredItems = items.filter(
    (i) =>
      i.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      i.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (i.programPath && i.programPath.toLowerCase().includes(searchTerm.toLowerCase()))
  )

  const activeCount = items.filter((i) => !i.disabled).length

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <Rocket className="w-6 h-6 text-amber-400" />
            <h2 className="text-2xl font-bold text-white tracking-tight">Автозагрузка и фоновые службы</h2>
          </div>
          <p className="text-sm text-zinc-400 mt-0.5">
            Управление элементами LaunchAgents и LaunchDaemons, запускаемыми при входе в систему
          </p>
        </div>
        <button
          onClick={scan}
          disabled={loading || actionLoading}
          className="px-3.5 py-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700/80 text-zinc-300 transition flex items-center gap-2 text-xs font-medium border border-zinc-700/60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Обновить</span>
        </button>
      </div>

      {/* Stats and Search bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-400">Всего служб: <strong className="text-white">{items.length}</strong></span>
          <span className="text-zinc-600">•</span>
          <span className="text-xs text-zinc-400">Активных: <strong className="text-emerald-400">{activeCount}</strong></span>
          <span className="text-zinc-600">•</span>
          <span className="text-xs text-zinc-400">Отключено: <strong className="text-zinc-400">{items.length - activeCount}</strong></span>
        </div>

        <div className="relative min-w-[260px]">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Поиск службы..."
            className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {successMessage && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-2xl flex items-center gap-3 text-sm">
          <CheckCircle2 className="w-5 h-5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Startup Items List */}
      <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-zinc-400 space-y-3">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-400" />
            <p className="text-sm">Сканирование каталогов LaunchAgents и LaunchDaemons...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center text-zinc-400">
            <ShieldCheck className="w-8 h-8 mx-auto text-zinc-600 mb-2" />
            <p className="text-base font-semibold text-white">Элементы автозагрузки не найдены</p>
            <p className="text-xs text-zinc-400 mt-1">Попробуйте изменить поисковый фильтр.</p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60 max-h-[500px] overflow-y-auto">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="p-3.5 flex items-center justify-between text-xs hover:bg-zinc-800/40 transition"
              >
                <div className="flex items-center gap-3.5 flex-1 min-w-0 pr-4">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                      item.disabled
                        ? 'bg-zinc-800 text-zinc-500'
                        : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                    }`}
                  >
                    <Power className="w-4 h-4" />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white truncate">{item.name}</span>
                      <span className="text-[10px] bg-zinc-800 text-zinc-400 px-1.5 py-0.5 rounded font-mono">
                        {item.type}
                      </span>
                      {item.disabled ? (
                        <span className="text-[9px] bg-zinc-800 text-zinc-400 px-1.5 py-0.5 rounded font-medium">
                          Отключено
                        </span>
                      ) : (
                        <span className="text-[9px] bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded font-medium border border-emerald-500/20">
                          Активно
                        </span>
                      )}
                    </div>
                    <p className="text-zinc-500 font-mono text-[10px] truncate max-w-md mt-0.5">
                      {item.programPath || item.label}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {item.running ? (
                    <button
                      onClick={() => handleStop(item)}
                      disabled={actionLoading}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 transition"
                    >
                      Остановить
                    </button>
                  ) : (
                    <button
                      onClick={() => handleStart(item)}
                      disabled={actionLoading || item.disabled}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 transition disabled:opacity-50"
                    >
                      Запустить
                    </button>
                  )}

                  <button
                    onClick={() => handleToggle(item)}
                    disabled={actionLoading}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                      item.disabled
                        ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                        : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {item.disabled ? 'Включить' : 'Отключить'}
                  </button>

                  <button
                    title="Показать в Finder"
                    onClick={() => window.electronAPI.revealInFinder(item.path)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-700/60 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>

                  <button
                    title="Удалить конфигурацию"
                    onClick={() => setItemToDelete(item)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {itemToDelete && (
        <ConfirmModal
          isOpen={true}
          title="Удаление службы автозагрузки"
          description={`Вы действительно хотите удалить конфигурационный файл службы "${itemToDelete.name}" (${itemToDelete.label})? Файл будет перемещен в Корзину.`}
          totalBytes={0}
          itemCount={1}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setItemToDelete(null)}
          isDeleting={actionLoading}
        />
      )}
    </div>
  )
}
