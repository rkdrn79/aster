import { useEffect, useRef, useState } from 'react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import {
  MAX_RESEARCH_PANEL_COLUMNS,
  type ResearchPanelColumn,
  type ResearchPanelDockLayout
} from './research-panel-dock-layout'
import {
  activateResearchPanel,
  evenResearchPanelColumns,
  moveResearchPanel,
  resizeResearchPanelColumns
} from './research-panel-dock-store'
import { closeResearchPanelTabs } from './research-panel-close'
import { focusResearchPanel } from './research-panel-focus'
import { useResearchPanelChrome } from './research-panel-host'
import {
  carriesResearchPanelTab,
  endResearchPanelTabDrag,
  overResearchPanelTabSlot,
  startResearchPanelTabDrag,
  useResearchPanelTabDrag
} from './research-panel-tab-drag'
import {
  COLUMN_HANDLE_PX,
  ColumnResizeHandle,
  DOCK_PADDING_PX,
  MIN_COLUMN_PX
} from './ResearchPanelColumnHandle'
import { ResearchPanelContent } from './ResearchPanelContent'
import { ResearchPanelDropZones } from './ResearchPanelDropZones'
import { ResearchPanelTab } from './ResearchPanelTab'
import { ResearchPanelTabBarTools } from './ResearchPanelTabBarTools'

export { MIN_COLUMN_PX }

/** The dock width at which every column gets its minimum; narrower, the dock scrolls sideways. */
export function researchPanelDockMinWidth(columnCount: number): number {
  const count = Math.max(1, columnCount)
  return count * MIN_COLUMN_PX + (count - 1) * COLUMN_HANDLE_PX + DOCK_PADDING_PX
}

type ColumnProps = {
  column: ResearchPanelColumn
  layout: ResearchPanelDockLayout
  projectKey: string
  position: number
  weight: number
  active: boolean
  mounted: ReadonlySet<string>
  /** The panel that fills the hub, when one does. */
  focusedPanelId: string | null
}

/** Which side of a tab a dragged tab would land on, given its slot among the column's others. */
function dropSide(
  others: readonly string[],
  slot: number | null,
  id: string
): 'before' | 'after' | null {
  if (slot === null) {
    return null
  }
  const index = others.indexOf(id)
  if (index === slot) {
    return 'before'
  }
  return slot === others.length && index === others.length - 1 ? 'after' : null
}

function ResearchPanelColumnView({
  column,
  layout,
  projectKey,
  position,
  weight,
  active,
  mounted,
  focusedPanelId
}: ColumnProps): React.JSX.Element {
  const options = { projectKey }
  const shown = layout.panels[column.activeId]
  // Why state, not a ref: the shown panel portals its controls into this node once it exists.
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const contexts = useResearchPanelChrome((state) => state.contexts)
  const draggedId = useResearchPanelTabDrag((state) => state.panelId)
  const over = useResearchPanelTabDrag((state) => state.over)
  const canSplit = column.panelIds.length > 1 && layout.columns.length < MAX_RESEARCH_PANEL_COLUMNS
  const focused = focusedPanelId !== null && column.panelIds.includes(focusedPanelId)
  const tabCount = column.panelIds.length
  const others = column.panelIds.filter((id) => id !== draggedId)
  // Why none for the tab's own place: a drop there changes nothing, so no bar promises it.
  const ownSlot = draggedId ? column.panelIds.indexOf(draggedId) : -1
  const slot = over?.columnId === column.id && over.slot !== ownSlot ? over.slot : null

  function activate(id: string): void {
    activateResearchPanel(id, options)
    // Why: the focused column keeps filling the hub with whichever of its tabs is shown.
    if (focused) {
      focusResearchPanel(projectKey, id)
    }
  }

  function onTabKeyDown(event: React.KeyboardEvent, id: string): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return
    }
    const index = column.panelIds.indexOf(id)
    const target =
      event.key === 'ArrowRight'
        ? column.panelIds[(index + 1) % tabCount]
        : event.key === 'ArrowLeft'
          ? column.panelIds[(index - 1 + tabCount) % tabCount]
          : event.key === 'Home'
            ? column.panelIds[0]
            : event.key === 'End'
              ? column.panelIds[tabCount - 1]
              : null
    if (target) {
      event.preventDefault()
      activate(target)
      requestAnimationFrame(() =>
        listRef.current
          ?.querySelector<HTMLElement>(`[data-research-panel-tab="${target}"] [role="tab"]`)
          ?.focus()
      )
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      closeResearchPanelTabs(id, projectKey)
      // Why: the focused tab is gone; the keyboard stays in the column on the tab that took its place.
      requestAnimationFrame(() =>
        listRef.current?.querySelector<HTMLElement>('[role="tab"][tabindex="0"]')?.focus()
      )
    }
  }

  return (
    <section
      data-research-panel-column={column.id}
      data-focused={layout.focusedColumnId === column.id ? 'true' : undefined}
      data-panel-focus={focused ? 'true' : undefined}
      className={cn(
        'flex flex-col overflow-hidden rounded-sm bg-background',
        // Why hidden, not removed: another column's panel fills the hub, and this one keeps its state.
        focusedPanelId !== null && !focused && 'hidden'
      )}
      // Why a real minimum: weights only share the room; a column never gets narrower than its panel can lay out in.
      style={{ flexGrow: weight, flexShrink: 1, flexBasis: 0, minWidth: MIN_COLUMN_PX }}
      onPointerDownCapture={() => {
        if (layout.focusedColumnId !== column.id) {
          activateResearchPanel(column.activeId, options)
        }
      }}
    >
      <div className="flex h-9 shrink-0 items-center gap-1 pr-1 pl-1.5">
        <div
          ref={listRef}
          role="tablist"
          aria-label={translate('research.panels.tabsLabel', 'Panels')}
          // Why basis 0: the strip takes what the actions leave, so its tabs shrink (and truncate) before
          // they ever reach the actions; only at the 4rem floor does it scroll, as it does for many tabs.
          className="scrollbar-none flex min-w-16 flex-[1_1_0%] items-center gap-1 overflow-x-auto"
          onWheel={(event) => {
            // Why: a plain wheel scrolls the strip sideways, as a mouse has no sideways wheel.
            if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
              event.currentTarget.scrollLeft += event.deltaY
            }
          }}
          onDragOver={(event) => {
            if (draggedId && carriesResearchPanelTab(event.nativeEvent)) {
              event.preventDefault()
              overResearchPanelTabSlot({ columnId: column.id, slot: others.length })
            }
          }}
          onDrop={(event) => {
            if (draggedId && carriesResearchPanelTab(event.nativeEvent)) {
              event.preventDefault()
              moveResearchPanel(draggedId, column.id, others.length, options)
              endResearchPanelTabDrag()
            }
          }}
        >
          {column.panelIds.map((id, index) => {
            const panel = layout.panels[id]
            return panel ? (
              <ResearchPanelTab
                key={id}
                panel={panel}
                selected={id === column.activeId}
                tabStop={id === column.activeId}
                context={contexts[id]}
                projectKey={projectKey}
                place={{
                  canSplit,
                  canMoveLeft: position > 0,
                  canMoveRight: position < layout.columns.length - 1,
                  hasSiblings: tabCount > 1,
                  hasTabsToTheRight: index < tabCount - 1,
                  focused: focused && id === focusedPanelId,
                  shown: id === column.activeId
                }}
                drop={draggedId === id ? null : dropSide(others, slot, id)}
                dragging={draggedId === id}
                onActivate={() => activate(id)}
                onDragStart={() => startResearchPanelTabDrag(id)}
                onDragOver={(event) => {
                  if (!draggedId || !carriesResearchPanelTab(event.nativeEvent)) {
                    return
                  }
                  event.preventDefault()
                  event.stopPropagation()
                  event.dataTransfer.dropEffect = 'move'
                  const rect = event.currentTarget.getBoundingClientRect()
                  const at = others.indexOf(id)
                  // Why the dragged tab's own spot when it is over itself: dropping there changes nothing.
                  overResearchPanelTabSlot({
                    columnId: column.id,
                    slot:
                      at === -1 ? ownSlot : event.clientX > rect.left + rect.width / 2 ? at + 1 : at
                  })
                }}
                onDrop={(event) => {
                  if (!draggedId || !carriesResearchPanelTab(event.nativeEvent)) {
                    return
                  }
                  event.preventDefault()
                  event.stopPropagation()
                  const target = useResearchPanelTabDrag.getState().over
                  if (target) {
                    moveResearchPanel(draggedId, target.columnId, target.slot, options)
                  }
                  endResearchPanelTabDrag()
                }}
                onDragEnd={endResearchPanelTabDrag}
                onKeyDown={(event) => onTabKeyDown(event, id)}
              />
            ) : null
          })}
        </div>
        <div
          ref={setToolbar}
          data-research-panel-toolbar=""
          // Why not shrinkable: a panel's own actions (New figure, the list) stay whole and clickable. The
          // cap leaves the strip its floor (4rem) plus the Focus and "⋯" buttons and the gaps; a panel with
          // more actions than that scrolls here, from its first one (`safe`), instead of clipping it.
          className="scrollbar-none flex max-w-[calc(100%-8.5rem)] shrink-0 items-center justify-end-safe gap-1 overflow-x-auto"
        />
        {shown ? (
          <ResearchPanelTabBarTools
            panel={shown}
            projectKey={projectKey}
            place={{
              canSplit,
              canMoveLeft: position > 0,
              canMoveRight: position < layout.columns.length - 1,
              hasSiblings: tabCount > 1,
              hasTabsToTheRight: false,
              focused,
              shown: true
            }}
          />
        ) : null}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">
        {column.panelIds.map((id) => {
          const panel = layout.panels[id]
          const visible = id === column.activeId
          return panel ? (
            <ResearchPanelContent
              key={id}
              panel={panel}
              visible={active && visible}
              mounted={visible || mounted.has(id)}
              toolbar={active && visible ? toolbar : null}
            />
          ) : null
        })}
        <ResearchPanelDropZones columnId={column.id} layout={layout} projectKey={projectKey} />
      </div>
    </section>
  )
}

/**
 * The panels beside the hub chat: columns of tabs on a stepped well, each panel an inset surface.
 * Only the person arranges it; the agent can link to a panel but never opens one.
 */
export function ResearchPanelDock({
  projectKey,
  layout,
  active = true,
  focusedPanelId = null
}: {
  projectKey: string
  layout: ResearchPanelDockLayout
  /** The hub is on screen, so its shown panels run. */
  active?: boolean
  /** The panel that fills the hub; the other columns step aside. */
  focusedPanelId?: string | null
}): React.JSX.Element | null {
  const containerRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState<ReadonlySet<string>>(() => new Set())
  const [draft, setDraft] = useState<number[] | null>(null)
  const visibleKey = layout.columns.map((column) => column.activeId).join('|')
  useEffect(() => {
    const visible = visibleKey ? visibleKey.split('|') : []
    setMounted((current) => {
      const live = [...current].filter((id) => id in layout.panels)
      const next = new Set([...live, ...visible])
      return next.size === current.size && visible.every((id) => current.has(id)) ? current : next
    })
  }, [visibleKey, layout.panels])
  if (layout.columns.length === 0) {
    return null
  }
  const weights =
    draft && draft.length === layout.columns.length
      ? draft
      : layout.columns.map((column) => column.weight)
  return (
    <div
      ref={containerRef}
      data-research-panel-dock=""
      // Why scrolls: when the columns cannot all keep their minimum they sit side by side and the dock scrolls, instead of crushing each panel.
      className="scrollbar-sleek flex min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-hidden bg-muted/50 p-1"
    >
      {layout.columns.map((column, index) => (
        <div key={column.id} className="contents">
          {index > 0 && focusedPanelId === null ? (
            <ColumnResizeHandle
              index={index}
              weights={weights}
              containerRef={containerRef}
              onDraft={setDraft}
              onCommit={(next) => resizeResearchPanelColumns(next, { projectKey })}
              onReset={() => evenResearchPanelColumns({ projectKey })}
            />
          ) : null}
          <ResearchPanelColumnView
            column={column}
            layout={layout}
            projectKey={projectKey}
            position={index}
            weight={weights[index]}
            active={active}
            mounted={mounted}
            focusedPanelId={focusedPanelId}
          />
        </div>
      ))}
    </div>
  )
}
