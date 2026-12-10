import React, { useMemo } from 'react'
import { formatBytes } from '../utils/format'

export interface TreemapItem {
  id: string
  label: string
  sizeBytes: number
  isDirectory?: boolean
}

interface Rect {
  item: TreemapItem
  x: number
  y: number
  w: number
  h: number
}

const PALETTE = [
  'bg-blue-500/80 hover:bg-blue-400/90',
  'bg-indigo-500/80 hover:bg-indigo-400/90',
  'bg-purple-500/80 hover:bg-purple-400/90',
  'bg-pink-500/80 hover:bg-pink-400/90',
  'bg-amber-500/80 hover:bg-amber-400/90',
  'bg-emerald-500/80 hover:bg-emerald-400/90',
  'bg-teal-500/80 hover:bg-teal-400/90',
  'bg-sky-500/80 hover:bg-sky-400/90',
  'bg-cyan-600/80 hover:bg-cyan-500/90',
  'bg-violet-600/80 hover:bg-violet-500/90',
]

/** Split items into two groups with roughly equal total size. */
function splitHalf(items: TreemapItem[]): [TreemapItem[], TreemapItem[]] {
  const total = items.reduce((acc, i) => acc + i.sizeBytes, 0)
  const left: TreemapItem[] = []
  const right: TreemapItem[] = []
  let leftSum = 0
  for (const item of items) {
    if (leftSum < total / 2 || left.length === 0) {
      left.push(item)
      leftSum += item.sizeBytes
    } else {
      right.push(item)
    }
  }
  if (right.length === 0 && left.length > 1) {
    right.push(left.pop()!)
  }
  return [left, right]
}

function layout(items: TreemapItem[], x: number, y: number, w: number, h: number, out: Rect[]): void {
  if (items.length === 0 || w <= 0 || h <= 0) return
  if (items.length === 1) {
    out.push({ item: items[0], x, y, w, h })
    return
  }
  const total = items.reduce((acc, i) => acc + i.sizeBytes, 0)
  if (total <= 0) return
  const [left, right] = splitHalf(items)
  const leftTotal = left.reduce((acc, i) => acc + i.sizeBytes, 0)
  const leftShare = leftTotal / total
  if (w >= h) {
    const lw = w * leftShare
    layout(left, x, y, lw, h, out)
    layout(right, x + lw, y, w - lw, h, out)
  } else {
    const lh = h * leftShare
    layout(left, x, y, w, lh, out)
    layout(right, x, y + lh, w, h - lh, out)
  }
}

interface Props {
  items: TreemapItem[]
  onSelect?: (item: TreemapItem) => void
  height?: number
}

/** Proportional treemap of the largest entries in the current folder. */
export const SizeTreemap: React.FC<Props> = ({ items, onSelect, height = 260 }) => {
  const rects = useMemo(() => {
    const sorted = [...items]
      .filter((i) => i.sizeBytes > 0)
      .sort((a, b) => b.sizeBytes - a.sizeBytes)
      .slice(0, 24)
    const out: Rect[] = []
    layout(sorted, 0, 0, 100, 100, out)
    return out
  }, [items])

  if (rects.length === 0) return null

  return (
    <div
      className="relative w-full bg-zinc-950/60 border border-zinc-800/80 rounded-2xl overflow-hidden"
      style={{ height }}
      role="img"
      aria-label="Treemap крупнейших элементов папки"
    >
      {rects.map((rect, idx) => {
        const pctOfParent = rect.w * rect.h
        const showLabel = rect.w > 9 && rect.h > 13
        return (
          <button
            key={rect.item.id}
            title={`${rect.item.label}\n${formatBytes(rect.item.sizeBytes)}${rect.item.isDirectory ? '\nНажмите, чтобы открыть' : ''}`}
            onClick={() => onSelect?.(rect.item)}
            className={`absolute ${PALETTE[idx % PALETTE.length]} border border-zinc-950/70 text-left overflow-hidden transition-colors ${
              rect.item.isDirectory ? 'cursor-pointer' : 'cursor-default'
            }`}
            style={{
              left: `${rect.x}%`,
              top: `${rect.y}%`,
              width: `${Math.max(rect.w, 0.4)}%`,
              height: `${Math.max(rect.h, 0.8)}%`,
            }}
          >
            {showLabel && (
              <span className="block px-2 py-1 leading-tight">
                <span className="block text-[11px] font-semibold text-white truncate">{rect.item.label}</span>
                <span className="block text-[10px] text-white/80 font-mono">{formatBytes(rect.item.sizeBytes)}</span>
                {pctOfParent < 1 && <span className="sr-only">{rect.item.sizeBytes}</span>}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
