import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { openResearchPanel } from './research-panel-dock-store'
import { researchPanelAllowsMany, type ResearchPanelDockLayout } from './research-panel-dock-layout'
import {
  RESEARCH_PANEL_ICONS,
  RESEARCH_PANEL_MENU_KINDS,
  researchPanelLabel
} from './research-panel-kinds'

/** The person's way to open a panel beside the hub chat; an open one is shown again. */
export function ResearchPanelMenu({
  projectKey,
  layout
}: {
  projectKey: string | null
  layout: ResearchPanelDockLayout
}): React.JSX.Element {
  const openKinds = new Set(Object.values(layout.panels).map((panel) => panel.kind))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" disabled={!projectKey}>
          <Plus aria-hidden />
          {translate('research.panels.add', 'Panel')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          {translate('research.panels.menuTitle', 'Open beside the chat')}
        </DropdownMenuLabel>
        {RESEARCH_PANEL_MENU_KINDS.map((kind) => {
          const Icon = RESEARCH_PANEL_ICONS[kind]
          const open = openKinds.has(kind) && !researchPanelAllowsMany(kind)
          return (
            <DropdownMenuItem
              key={kind}
              onSelect={() => {
                openResearchPanel({ kind }, { projectKey })
              }}
            >
              <Icon aria-hidden />
              <span className="min-w-0 flex-1 truncate">{researchPanelLabel(kind)}</span>
              {open ? (
                <span className="text-xs text-muted-foreground">
                  {translate('research.panels.isOpen', 'Open')}
                </span>
              ) : null}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
