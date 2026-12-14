import { ChevronRight } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchTreeRow } from './research-sidebar-tree'

/** The fold control: mouse only, since Left and Right do it from the keyboard. */
export function FoldButton({
  row,
  onToggle
}: {
  row: ResearchTreeRow
  onToggle: (row: ResearchTreeRow) => void
}): React.JSX.Element {
  if (!row.expandable) {
    return <span aria-hidden className="size-4 shrink-0" />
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
      className="flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground"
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
      className="ml-auto shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
    >
      {value}
    </span>
  ) : null
}
