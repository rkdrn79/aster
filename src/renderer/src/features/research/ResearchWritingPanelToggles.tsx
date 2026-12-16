import { useRef, useState } from 'react'
import { translate } from '@/i18n/i18n'
import { GripVertical } from 'lucide-react'
import { ResearchSegmentedTrack, researchSegmentClass } from './research-segmented-track'
import {
  DEFAULT_WRITING_PANE_ORDER,
  visibleWritingPaneIndexes,
  type WritingPaneIndex,
  type WritingPaneOrder,
  type WritingPaneVisibility
} from './research-writing-pane-ratios'

// Why functions: the labels follow the interface language, which can change after this module loads.
const paneLabels = (): readonly [string, string, string] => [
  translate('research.writing.pane.agent', 'Agent'),
  'TeX',
  'PDF'
]
const PANES = ['agent', 'source', 'reader'] as const
const paneTabLabels = (): readonly [string, string, string] => [
  translate('research.writing.pane.agentTab', 'Writing agent'),
  translate('research.writing.pane.sourceTab', 'TeX source'),
  translate('research.writing.pane.readerTab', 'PDF reader')
]

/**
 * A narrow hub panel shows TeX or PDF, picked here in the dock tab bar instead of a full-width
 * row above the text. Arrow keys move between the two.
 */
export function ResearchWritingPaneSwitch({
  order,
  activePane,
  onSelect
}: {
  order: WritingPaneOrder
  activePane: (typeof PANES)[number]
  onSelect: (pane: (typeof PANES)[number]) => void
}): React.JSX.Element {
  const indexes = order.filter((index) => index !== 0)
  return (
    <ResearchSegmentedTrack
      role="radiogroup"
      aria-label={translate('research.writing.paneSwitch', 'Writing pane')}
      className="h-7"
    >
      {indexes.map((index, position) => {
        const active = activePane === PANES[index]
        return (
          <button
            key={PANES[index]}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={paneTabLabels()[index]}
            title={paneTabLabels()[index]}
            tabIndex={active ? 0 : -1}
            data-state={active ? 'active' : 'inactive'}
            className={researchSegmentClass(active, 'px-2.5')}
            onClick={() => onSelect(PANES[index])}
            onKeyDown={(event) => {
              const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
              const next = indexes[position + step]
              if (step !== 0 && next !== undefined) {
                event.preventDefault()
                onSelect(PANES[next])
                const sibling =
                  step > 0
                    ? event.currentTarget.nextElementSibling
                    : event.currentTarget.previousElementSibling
                if (sibling instanceof HTMLElement) {
                  sibling.focus()
                }
              }
            }}
          >
            {paneLabels()[index]}
          </button>
        )
      })}
    </ResearchSegmentedTrack>
  )
}

/** Narrow windows show one Writing pane at a time, picked from this segmented control. */
export function ResearchWritingPaneTabs({
  wide,
  withoutAgent = false,
  order,
  activePane,
  onSelect
}: {
  wide: boolean
  /** In a hub panel the hub chat is the agent, so there is no agent pane to pick. */
  withoutAgent?: boolean
  order: WritingPaneOrder
  activePane: (typeof PANES)[number]
  onSelect: (pane: (typeof PANES)[number]) => void
}): React.JSX.Element {
  return (
    <nav
      className="shrink-0 justify-center border-b border-border px-3 py-2"
      style={{ display: wide ? 'none' : 'flex' }}
      aria-label={translate('research.writing.pane.group', 'Writing panes')}
    >
      <ResearchSegmentedTrack enabled={!wide} className="w-full max-w-md">
        {order
          .filter((index) => !withoutAgent || index !== 0)
          .map((index) => {
            const active = activePane === PANES[index]
            return (
              <button
                key={PANES[index]}
                type="button"
                aria-current={active ? 'page' : undefined}
                data-state={active ? 'active' : 'inactive'}
                className={researchSegmentClass(active, 'h-7 flex-1')}
                onClick={() => onSelect(PANES[index])}
              >
                {paneTabLabels()[index]}
              </button>
            )
          })}
      </ResearchSegmentedTrack>
    </nav>
  )
}

export function ResearchWritingPanelToggles({
  wide,
  withoutAgent = false,
  visiblePanes,
  order = DEFAULT_WRITING_PANE_ORDER,
  onToggle,
  onReorder
}: {
  wide: boolean
  /** In a hub panel the hub chat is the agent, so only TeX and PDF toggle. */
  withoutAgent?: boolean
  visiblePanes: WritingPaneVisibility
  order?: WritingPaneOrder
  onToggle: (index: WritingPaneIndex) => void
  onReorder?: (first: WritingPaneIndex, second: WritingPaneIndex) => void
}): React.JSX.Element {
  const openCount = visibleWritingPaneIndexes(visiblePanes).length
  const dragSource = useRef<WritingPaneIndex | null>(null)
  const [dropTarget, setDropTarget] = useState<WritingPaneIndex | null>(null)

  function clearDrag(): void {
    dragSource.current = null
    setDropTarget(null)
  }

  return (
    <div
      className="items-center gap-0.5 rounded-lg bg-muted p-0.5"
      style={{ display: wide ? 'flex' : 'none' }}
      role="group"
      aria-label={translate('research.writing.pane.toggles', 'Writing panels')}
    >
      {order
        .filter((index) => !withoutAgent || index !== 0)
        .map((index) => (
          <span
            key={index}
            className={dropTarget === index ? 'rounded-md ring-2 ring-ring' : undefined}
          >
            <button
              type="button"
              // Why raised, not a slide: any of the panes can be on at once, so each shown pane lifts.
              className="group/pane-toggle inline-flex h-7 items-center gap-1 rounded-md pr-3 pl-2 text-xs font-medium whitespace-nowrap text-muted-foreground transition-[color,background-color,box-shadow] duration-(--duration-fast) ease-out-quint outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-pressed:bg-raised aria-pressed:text-foreground aria-pressed:shadow-raised"
              aria-pressed={visiblePanes[index]}
              data-state={visiblePanes[index] ? 'on' : 'off'}
              aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
              title={
                visiblePanes[index]
                  ? translate('research.writing.pane.hide', 'Hide {{pane}}. Drag to reorder.', {
                      pane: paneLabels()[index]
                    })
                  : translate('research.writing.pane.show', 'Show {{pane}}. Drag to reorder.', {
                      pane: paneLabels()[index]
                    })
              }
              disabled={visiblePanes[index] && openCount === 1}
              onClick={() => onToggle(index)}
              draggable={wide && Boolean(onReorder)}
              onDragStart={(event) => {
                dragSource.current = index
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', String(index))
              }}
              onDragOver={(event) => {
                if (dragSource.current === null || dragSource.current === index) {
                  return
                }
                event.preventDefault()
                setDropTarget(index)
              }}
              onDragLeave={() => setDropTarget(null)}
              onDrop={(event) => {
                event.preventDefault()
                if (dragSource.current !== null && dragSource.current !== index) {
                  onReorder?.(dragSource.current, index)
                }
                clearDrag()
              }}
              onDragEnd={clearDrag}
              onKeyDown={(event) => {
                if (!event.altKey || !onReorder) {
                  return
                }
                const direction =
                  event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
                const adjacent = order[order.indexOf(index) + direction]
                if (direction !== 0 && adjacent !== undefined) {
                  event.preventDefault()
                  onReorder(index, adjacent)
                }
              }}
            >
              <GripVertical
                className="size-4 opacity-0 transition-opacity duration-(--duration-fast) group-hover/pane-toggle:opacity-50 group-focus-visible/pane-toggle:opacity-50"
                aria-hidden
              />
              {paneLabels()[index]}
            </button>
          </span>
        ))}
    </div>
  )
}
