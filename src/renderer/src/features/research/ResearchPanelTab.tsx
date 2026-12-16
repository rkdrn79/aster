import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchPanel } from './research-panel-dock-layout'
import { closeResearchPanelTabs } from './research-panel-close'
import { researchPanelActions, type ResearchPanelPlace } from './research-panel-actions'
import { useResearchPanelChrome } from './research-panel-host'
import { RESEARCH_PANEL_ICONS } from './research-panel-kinds'
import { RESEARCH_PANEL_TAB_DRAG_TYPE } from './research-panel-tab-drag'
import {
  useResearchPanelCount,
  useResearchPanelShortcut,
  useResearchPanelTabLabel,
  useResearchPanelUnsaved
} from './research-panel-tab-label'

/** A tab's right-click menu: the panel's own actions first, then the dock's. */
function ResearchPanelTabMenuItems({
  panel,
  projectKey,
  place
}: {
  panel: ResearchPanel
  projectKey: string
  place: ResearchPanelPlace
}): React.JSX.Element {
  // Why read here: this mounts when the menu opens, so a page's items are never stale.
  const own = useResearchPanelChrome.getState().menus[panel.id]?.() ?? []
  const actions = researchPanelActions(panel, projectKey, place)
  return (
    <>
      {own.map((item, index) => {
        const Icon = item.icon
        return (
          <div key={item.id} className="contents">
            {item.separatorBefore && index > 0 ? <ContextMenuSeparator /> : null}
            <ContextMenuItem disabled={item.disabled} onSelect={item.onSelect}>
              {Icon ? <Icon aria-hidden /> : null}
              {item.label}
              {item.shortcut ? <ContextMenuShortcut>{item.shortcut}</ContextMenuShortcut> : null}
            </ContextMenuItem>
          </div>
        )
      })}
      {actions.map((action, index) => (
        <div key={action.id} className="contents">
          {action.separatorBefore && (index > 0 || own.length > 0) ? (
            <ContextMenuSeparator />
          ) : null}
          <ContextMenuItem disabled={action.disabled} onSelect={action.run}>
            <action.icon aria-hidden />
            {action.label}
            {action.shortcut ? <ContextMenuShortcut>{action.shortcut}</ContextMenuShortcut> : null}
          </ContextMenuItem>
        </div>
      ))}
    </>
  )
}

/**
 * One tab of a dock column: the panel's icon and name, and its close button. It drags to reorder
 * or move between columns, closes on a middle click, opens the panel's menu on right-click, and
 * is one tab stop of its column (arrows move between tabs, Delete closes).
 */
export function ResearchPanelTab({
  panel,
  selected,
  tabStop,
  context,
  projectKey,
  place,
  drop,
  dragging,
  onActivate,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onKeyDown
}: {
  panel: ResearchPanel
  selected: boolean
  tabStop: boolean
  context: string | undefined
  projectKey: string
  place: ResearchPanelPlace
  /** The dragged tab would land on this tab's near side. */
  drop: 'before' | 'after' | null
  dragging: boolean
  onActivate: () => void
  onDragStart: (event: React.DragEvent<HTMLDivElement>) => void
  onDragOver: (event: React.DragEvent<HTMLDivElement>) => void
  onDrop: (event: React.DragEvent<HTMLDivElement>) => void
  onDragEnd: () => void
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void
}): React.JSX.Element {
  const Icon = RESEARCH_PANEL_ICONS[panel.kind]
  const label = useResearchPanelTabLabel(panel)
  const shortcut = useResearchPanelShortcut(panel.kind)
  const unsaved = useResearchPanelUnsaved(panel)
  const count = useResearchPanelCount(panel)
  const unsavedLabel = translate('research.panels.unsaved', 'Unsaved changes')
  const tabRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Why: a column with many tabs scrolls; the one just shown must not sit out of view.
    if (selected) {
      tabRef.current?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
    }
  }, [selected])
  const closeLabel = translate('research.panels.close', 'Close {{panel}}', { panel: label })
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={tabRef}
          data-research-panel-tab={panel.id}
          className={cn(
            // Why shrinkable: in a narrow column the tabs give way (the label ends in an ellipsis, the full
            // name is the tooltip) instead of running under the bar's actions. The floor holds the icon
            // and the close button. The other tabs give up their room first (as a long title does in the
            // palette), the shown tab only after them, and a strip whose tabs are all at the floor scrolls,
            // as it does for many tabs.
            'group/panel-tab relative flex h-7 min-w-16 items-center rounded-md transition-colors duration-(--duration-fast)',
            selected
              ? 'shrink bg-accent text-foreground'
              : 'shrink-[999] text-muted-foreground hover:bg-accent/60',
            dragging && 'opacity-50'
          )}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData(RESEARCH_PANEL_TAB_DRAG_TYPE, panel.id)
            onDragStart(event)
          }}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragEnd={onDragEnd}
          // Why: the middle button would start autoscroll; the tab closes on its click instead.
          onMouseDown={(event) => {
            if (event.button === 1) {
              event.preventDefault()
            }
          }}
          onAuxClick={(event) => {
            if (event.button === 1) {
              event.preventDefault()
              closeResearchPanelTabs(panel.id, projectKey)
            }
          }}
        >
          {drop ? (
            <span
              aria-hidden
              data-research-panel-tab-drop={drop}
              className={cn(
                'pointer-events-none absolute inset-y-1 w-0.5 rounded-full bg-ring',
                drop === 'before' ? '-left-[3px]' : '-right-[3px]'
              )}
            />
          ) : null}
          <button
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`research-panel-${panel.id}`}
            tabIndex={tabStop ? 0 : -1}
            // Why a tooltip always: the name is cut at 10rem, and the file or count a header used to show rides along.
            title={[label, context, shortcut].filter(Boolean).join(' · ')}
            aria-label={unsaved ? `${label}, ${unsavedLabel}` : undefined}
            className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md pr-1 pl-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={onActivate}
            onKeyDown={onKeyDown}
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            <span className="max-w-40 min-w-0 truncate">{label}</span>
            {count !== null ? (
              <span className="shrink-0 text-muted-foreground tabular-nums">{count}</span>
            ) : null}
            {unsaved ? (
              <span
                role="img"
                aria-label={unsavedLabel}
                title={unsavedLabel}
                className="size-1.5 shrink-0 rounded-full bg-foreground/70"
              />
            ) : null}
          </button>
          <button
            type="button"
            // Why out of the tab order: Delete closes the focused tab, and ⌘W the shown one.
            tabIndex={-1}
            aria-label={closeLabel}
            title={closeLabel}
            className={cn(
              // Why size-6: 24px is the desktop minimum for a pointer target.
              'mr-0.5 flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-foreground/8 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring',
              selected ? 'opacity-100' : 'opacity-0 group-hover/panel-tab:opacity-100'
            )}
            onClick={() => closeResearchPanelTabs(panel.id, projectKey)}
          >
            <X aria-hidden className="size-3.5" />
          </button>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-56">
        <ResearchPanelTabMenuItems panel={panel} projectKey={projectKey} place={place} />
      </ContextMenuContent>
    </ContextMenu>
  )
}
