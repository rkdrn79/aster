import { forwardRef } from 'react'
import { ChevronRight, PanelRight, Plus } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchTreeRow } from './research-sidebar-tree'

/**
 * The fold control: mouse only, since Left and Right do it from the keyboard. It draws 16px but
 * takes clicks over 24px (the ::before), the desktop minimum for a pointer target.
 */
export function FoldButton({
  row,
  onToggle,
  className
}: {
  row: ResearchTreeRow
  onToggle: (row: ResearchTreeRow) => void
  className?: string
}): React.JSX.Element {
  if (!row.expandable) {
    return <span aria-hidden className={cn('size-4 shrink-0', className)} />
  }
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={
        row.expanded
          ? translate('research.tree.collapse', 'Collapse')
          : translate('research.tree.expand', 'Expand')
      }
      className={cn(
        'relative flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none before:absolute before:-inset-1 hover:text-foreground',
        className
      )}
      onClick={(event) => {
        event.stopPropagation()
        onToggle(row)
      }}
    >
      <ChevronRight
        aria-hidden
        className={cn(
          'size-3.5 transition-transform duration-(--duration-fast) ease-out-quint motion-reduce:transition-none',
          row.expanded && 'rotate-90'
        )}
      />
    </button>
  )
}

/** A quiet number at the row's end; its tooltip says what it counts ("2 Runs"). */
export function Count({
  value,
  label
}: {
  value: number
  label: string
}): React.JSX.Element | null {
  return value > 0 ? (
    <span
      aria-label={label}
      title={label}
      className="ml-auto shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
    >
      {value}
    </span>
  ) : null
}

/** Says a row's panel is shown beside the chat, which is not where the person is. */
export function OpenMark(): React.JSX.Element {
  const label = translate('research.tree.openBeside', 'Open beside the chat')
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-tree-open-mark=""
      className="ml-auto flex shrink-0 text-muted-foreground"
    >
      <PanelRight aria-hidden className="size-3.5" />
    </span>
  )
}

/**
 * A group row's "+": shown while the row is hovered or focused, and always on an empty group, so
 * the way to start one is in sight. Mouse only; the row's menu key opens the same thing.
 */
export const TreeAddButton = forwardRef<
  HTMLButtonElement,
  { label: string; shown: boolean } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'>
>(function TreeAddButton({ label, shown, className, ...rest }, ref) {
  return (
    <button
      {...rest}
      ref={ref}
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      data-tree-add=""
      className={cn(
        '-mr-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-opacity duration-(--duration-fast) ease-out-quint hover:bg-foreground/8 hover:text-foreground data-[state=open]:bg-foreground/8 data-[state=open]:opacity-100',
        shown
          ? 'opacity-100'
          : 'opacity-0 group-hover/tree-row:opacity-100 group-focus-visible/tree-row:opacity-100',
        className
      )}
    >
      <Plus aria-hidden className="size-3.5" />
    </button>
  )
})
