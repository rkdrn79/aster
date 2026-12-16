import { useState } from 'react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'

/** The narrowest a panel column gets; below it a panel's own layout stops working. */
export const MIN_COLUMN_PX = 240
/** The gap between two columns, which is also the drag handle. */
export const COLUMN_HANDLE_PX = 8
/** The dock's own inset (`p-1` on both sides). */
export const DOCK_PADDING_PX = 8
const KEY_STEP = 0.1

/** What the columns share: the dock without its inset and the handles between them. */
function columnsWidthOf(dockWidth: number, columnCount: number): number {
  return Math.max(1, dockWidth - DOCK_PADDING_PX - Math.max(0, columnCount - 1) * COLUMN_HANDLE_PX)
}

/** The gap between two columns, which drags or arrow-keys their share of the dock's width. */
export function ColumnResizeHandle({
  index,
  weights,
  containerRef,
  onDraft,
  onCommit,
  onReset
}: {
  index: number
  weights: readonly number[]
  containerRef: React.RefObject<HTMLDivElement | null>
  onDraft: (weights: number[] | null) => void
  onCommit: (weights: number[]) => void
  /** A double click: the columns go back to an even share. */
  onReset: () => void
}): React.JSX.Element {
  const [dragging, setDragging] = useState(false)

  function shifted(deltaShare: number): number[] {
    const next = [...weights]
    const pair = next[index - 1] + next[index]
    const total = next.reduce((sum, weight) => sum + weight, 0)
    const width = containerRef.current?.getBoundingClientRect().width ?? 0
    const columnsWidth = columnsWidthOf(width, next.length)
    const minShare =
      width > 0 ? Math.min(pair / 2, (MIN_COLUMN_PX / columnsWidth) * total) : pair * 0.2
    const left = Math.min(pair - minShare, Math.max(minShare, next[index - 1] + deltaShare * total))
    next[index - 1] = left
    next[index] = pair - left
    return next
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={translate('research.panels.resizeColumns', 'Resize panel columns')}
      tabIndex={0}
      className="group relative w-2 shrink-0 cursor-col-resize outline-none"
      onDoubleClick={onReset}
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return
        }
        event.preventDefault()
        const handle = event.currentTarget
        handle.setPointerCapture?.(event.pointerId)
        const startX = event.clientX
        const width = containerRef.current?.getBoundingClientRect().width ?? 0
        const columnsWidth = columnsWidthOf(width, weights.length)
        let draft: number[] = [...weights]
        setDragging(true)
        const move = (moved: PointerEvent): void => {
          draft = width > 0 ? shifted((moved.clientX - startX) / columnsWidth) : draft
          onDraft(draft)
        }
        const end = (): void => {
          handle.removeEventListener('pointermove', move)
          handle.removeEventListener('pointerup', end)
          handle.removeEventListener('pointercancel', end)
          setDragging(false)
          onDraft(null)
          onCommit(draft)
        }
        handle.addEventListener('pointermove', move)
        handle.addEventListener('pointerup', end)
        handle.addEventListener('pointercancel', end)
      }}
      onKeyDown={(event) => {
        const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
        if (direction === 0) {
          return
        }
        event.preventDefault()
        onCommit(shifted((direction * KEY_STEP) / Math.max(1, weights.length)))
      }}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-2 left-1/2 w-px -translate-x-1/2 transition-colors duration-(--duration-fast) group-hover:bg-ring group-focus-visible:bg-ring',
          dragging ? 'bg-ring' : 'bg-transparent'
        )}
      />
    </div>
  )
}
