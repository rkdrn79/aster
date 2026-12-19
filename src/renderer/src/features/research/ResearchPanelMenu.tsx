import { Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { useShortcutLabel } from '@/hooks/useShortcutLabel'
import { basename } from '@/lib/path'
import { useClosedResearchPanels } from './research-panel-closed-stack'
import {
  nextClosedResearchPanel,
  openResearchPanel,
  reopenClosedResearchPanel
} from './research-panel-dock-store'
import {
  researchPanelAllowsMany,
  type ResearchPanelDockLayout,
  type ResearchPanelKind
} from './research-panel-dock-layout'
import { RESEARCH_PANEL_ICONS, researchPanelLabel } from './research-panel-kinds'
import { useResearchPanelShortcut } from './research-panel-tab-label'
import { researchPanelMenuKinds, useResearchExperimentsShown } from './research-experiments-in-view'

function PanelMenuItem({
  kind,
  open,
  projectKey
}: {
  kind: ResearchPanelKind
  open: boolean
  projectKey: string | null
}): React.JSX.Element {
  const Icon = RESEARCH_PANEL_ICONS[kind]
  const shortcut = useResearchPanelShortcut(kind)
  return (
    <DropdownMenuItem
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
      {shortcut ? <DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut> : null}
    </DropdownMenuItem>
  )
}

/** "Reopen Figures ⌘⇧T": the dock's last closed panel, when there is one to bring back. */
function ReopenClosedPanelItem({
  projectKey
}: {
  projectKey: string | null
}): React.JSX.Element | null {
  // Why subscribe: the label follows the stack, and the store hands out a new list on each change.
  useClosedResearchPanels((state) => (projectKey ? state.byProject[projectKey] : undefined))
  const shortcut = useShortcutLabel('tab.reopenClosed')
  const next = nextClosedResearchPanel(projectKey)
  if (!next) {
    return null
  }
  const { entry } = next
  const panel =
    entry.kind === 'editor' && entry.file
      ? basename(entry.file.relativePath || entry.file.filePath)
      : researchPanelLabel(entry.kind)
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => reopenClosedResearchPanel({ projectKey })}>
        <RotateCcw aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          {translate('research.panels.reopen', 'Reopen {{panel}}', { panel })}
        </span>
        <DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut>
      </DropdownMenuItem>
    </>
  )
}

/** The person's way to open a panel beside the hub chat; an open one is shown again. */
export function ResearchPanelMenu({
  projectKey,
  layout
}: {
  projectKey: string | null
  layout: ResearchPanelDockLayout
}): React.JSX.Element {
  const openKinds = new Set(Object.values(layout.panels).map((panel) => panel.kind))
  const showExperiments = useResearchExperimentsShown()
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
        {researchPanelMenuKinds(showExperiments).map((kind) => (
          <PanelMenuItem
            key={kind}
            kind={kind}
            open={openKinds.has(kind) && !researchPanelAllowsMany(kind)}
            projectKey={projectKey}
          />
        ))}
        <ReopenClosedPanelItem projectKey={projectKey} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
