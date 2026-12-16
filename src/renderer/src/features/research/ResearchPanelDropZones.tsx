import { useState } from 'react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { researchPanelColumnOf, type ResearchPanelDockLayout } from './research-panel-dock-layout'
import { moveResearchPanelBesideColumnInLayout } from './research-panel-dock-layout-edit'
import { moveResearchPanel, moveResearchPanelBesideColumn } from './research-panel-dock-store'
import {
  carriesResearchPanelTab,
  endResearchPanelTabDrag,
  useResearchPanelTabDrag
} from './research-panel-tab-drag'

type Zone = 'before' | 'after' | 'tabs'

/**
 * Drop targets over a column's content while a dock tab is dragged: its left and right edges make
 * a column of their own on that side, its middle joins the tab to this column. A zone the dock
 * cannot honour (a fourth column, or dropping a lone tab on its own column) is not offered.
 */
export function ResearchPanelDropZones({
  columnId,
  layout,
  projectKey
}: {
  columnId: string
  layout: ResearchPanelDockLayout
  projectKey: string
}): React.JSX.Element | null {
  const dragged = useResearchPanelTabDrag((state) => state.panelId)
  const [over, setOver] = useState<Zone | null>(null)
  if (!dragged || !(dragged in layout.panels)) {
    return null
  }
  const own = researchPanelColumnOf(layout, dragged)?.id === columnId
  const edges =
    moveResearchPanelBesideColumnInLayout(layout, dragged, columnId, 'after', () => 'probe') !==
    layout
  const zones: { zone: Zone; className: string; label: string }[] = [
    ...(edges
      ? [
          {
            zone: 'before' as const,
            className: 'inset-y-0 left-0 w-1/4',
            label: translate('research.panels.dropLeft', 'Open to the left')
          }
        ]
      : []),
    ...(own
      ? []
      : [
          {
            zone: 'tabs' as const,
            className: edges ? 'inset-y-0 left-1/4 w-1/2' : 'inset-0',
            label: translate('research.panels.dropTabs', 'Add as a tab here')
          }
        ]),
    ...(edges
      ? [
          {
            zone: 'after' as const,
            className: 'inset-y-0 right-0 w-1/4',
            label: translate('research.panels.dropRight', 'Open to the right')
          }
        ]
      : [])
  ]
  if (zones.length === 0) {
    return null
  }
  const options = { projectKey }
  return (
    <div data-research-panel-drop-zones="" className="absolute inset-0 z-30">
      {zones.map(({ zone, className, label }) => (
        <div
          key={zone}
          data-research-panel-drop-zone={zone}
          className={cn(
            'absolute flex items-center justify-center p-2 transition-colors duration-(--duration-fast)',
            over === zone ? 'bg-accent/70' : 'bg-foreground/4',
            className
          )}
          onDragOver={(event) => {
            if (!carriesResearchPanelTab(event.nativeEvent)) {
              return
            }
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            setOver(zone)
          }}
          onDragLeave={() => setOver((current) => (current === zone ? null : current))}
          onDrop={(event) => {
            if (!carriesResearchPanelTab(event.nativeEvent)) {
              return
            }
            event.preventDefault()
            setOver(null)
            if (zone === 'tabs') {
              moveResearchPanel(dragged, columnId, Number.MAX_SAFE_INTEGER, options)
            } else {
              moveResearchPanelBesideColumn(dragged, columnId, zone, options)
            }
            endResearchPanelTabDrag()
          }}
        >
          <span
            className={cn(
              'pointer-events-none rounded-lg px-3 py-2 text-xs text-foreground ring-1 transition-opacity duration-(--duration-fast)',
              over === zone
                ? 'bg-accent opacity-100 ring-ring'
                : 'bg-background/70 opacity-0 ring-foreground/10'
            )}
          >
            {label}
          </span>
        </div>
      ))}
    </div>
  )
}
