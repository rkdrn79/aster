import { useMemo } from 'react'
import { FlaskConical, MessageSquareText, PanelLeftOpen, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useSystemPrefersDark } from '@/components/terminal-pane/use-system-prefers-dark'
import { resolveLeftSidebarStyleVariables } from '@/lib/left-sidebar-appearance'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import { ResearchProjectMonogram } from './ResearchProjectMonogram'
import { ResearchNavigation } from './ResearchNavigation'
import { ResearchProjectSwitcher } from './ResearchProjectSwitcher'
import { ResearchWorkspaceShortcut } from './ResearchWorkspaceShortcut'
import { useResearchSideFocus } from './ResearchNavigationProjectRow'
import { useResearchActiveProject } from './research-home-projects'
import { useRemoteHostLabel } from './research-host-label'
import { openResearchView } from './research-navigation'
import { useResearchPanelDockLayout } from './research-panel-dock-store'
import { openResearchExperiments, openResearchSpace } from './research-sidebar-open'
import { visibleResearchItems, type ResearchProjectItem } from './research-sidebar-order'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'
import { researchExperimentsCurrent, researchSpaceCurrent } from './research-sidebar-tree-current'
import { RESEARCH_SPACE_ICONS, researchSpaceLabel } from './ResearchSidebarTreeRow'
import { RESEARCH_SPACES } from './research-sidebar-tree'
import { toggleResearchSideSidebar, useResearchSideSidebarCollapsed } from './research-side-sidebar'
import { useResearchExperimentsShown } from './research-experiments-in-view'

function RailButton({
  label,
  current,
  onClick,
  children
}: {
  label: string
  current?: boolean
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={current ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label={label}
          aria-current={current ? 'page' : undefined}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

/** A narrow side's sidebar: the same project and pages as icons, so the page keeps its room. */
function ResearchSideRail(): React.JSX.Element {
  const { project, workspace } = useResearchActiveProject()
  const hostLabel = useRemoteHostLabel(workspace?.executionHostId)
  const activeView = useAppStore((state) => state.activeView)
  const focused = useResearchSideFocus((state) => state.focused)
  const name =
    project?.name ?? workspace?.name ?? translate('research.navigation.project', 'Project')
  const layout = useResearchPanelDockLayout(project?.key ?? null)
  const place = {
    insideProject: true,
    activeView,
    activeProjectKey: project?.key ?? null,
    hubSessionId: undefined,
    layout
  }
  const shownSpace =
    researchExperimentsCurrent(place) ||
    RESEARCH_SPACES.some((space) => researchSpaceCurrent(space, place))
  // Why the person's order: the rail is the same list as the full sidebar, as icons.
  const order = useResearchSidebarTreeState((state) => state.order)
  const showExperiments = useResearchExperimentsShown()
  const railItem = (item: ResearchProjectItem): React.ReactNode => {
    if (item === 'chat') {
      return (
        <RailButton
          key={item}
          label={translate('research.navigation.hub', 'Chat')}
          current={activeView === 'research-hub' && !shownSpace}
          onClick={() => openResearchView('research-hub')}
        >
          <MessageSquareText aria-hidden />
        </RailButton>
      )
    }
    if (!project) {
      return null
    }
    if (item === 'experiments') {
      return showExperiments ? (
        <RailButton
          key={item}
          label={translate('research.navigation.experiments', 'Experiments')}
          current={researchExperimentsCurrent(place)}
          onClick={() => openResearchExperiments(project)}
        >
          <FlaskConical aria-hidden />
        </RailButton>
      ) : null
    }
    const Icon = RESEARCH_SPACE_ICONS[item]
    return (
      <RailButton
        key={item}
        label={researchSpaceLabel(item)}
        current={researchSpaceCurrent(item, place)}
        onClick={() => openResearchSpace(project, item)}
      >
        <Icon aria-hidden />
      </RailButton>
    )
  }
  return (
    <nav
      aria-label={translate('research.navigation.pagesOf', '{{name}} pages', { name })}
      className="flex min-h-0 flex-1 flex-col items-center gap-1"
    >
      <ResearchProjectSwitcher>
        <button
          type="button"
          aria-label={translate('research.navigation.switchProjectOf', '{{name}}, switch project', {
            name
          })}
          title={hostLabel ? `${name} · ${hostLabel}` : name}
          className={cn(
            'flex size-8 items-center justify-center rounded-lg outline-none transition-colors duration-(--duration-fast) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent',
            focused && 'ring-1 ring-primary/60'
          )}
        >
          <ResearchProjectMonogram name={name} color={project?.badgeColor ?? null} />
        </button>
      </ResearchProjectSwitcher>
      <span aria-hidden className="my-1 h-px w-6 bg-worktree-sidebar-border" />
      {visibleResearchItems(order).map((item) => railItem(item))}
      <span className="mt-auto" />
      <RailButton
        label={translate('research.navigation.showFull', 'Show full sidebar')}
        onClick={toggleResearchSideSidebar}
      >
        <PanelLeftOpen aria-hidden />
      </RailButton>
      <RailButton
        label={translate('research.tree.closeColumn', 'Close {{name}}', { name })}
        onClick={() => void window.api.researchWindow.sideCommand({ kind: 'close' })}
      >
        <X aria-hidden />
      </RailButton>
    </nav>
  )
}

/**
 * A project side's sidebar, the main window's for its own project: name and switcher, Workbench
 * with its chats, Experiments, Writing, Figures, Rebuttal, Library and the workspace. It folds to
 * icons by hand, or by itself when the side is narrow.
 */
export function ResearchSideSidebar(): React.JSX.Element {
  const collapsed = useResearchSideSidebarCollapsed()
  const settings = useAppStore((state) => state.settings)
  const systemPrefersDark = useSystemPrefersDark()
  const style = useMemo(
    () => resolveLeftSidebarStyleVariables(settings, systemPrefersDark),
    [settings, systemPrefersDark]
  )
  return (
    <aside
      aria-label={translate('research.navigation.projectSidebar', 'Project sidebar')}
      data-research-side-sidebar={collapsed ? 'icons' : 'full'}
      className={cn(
        'left-sidebar-tokens scrollbar-sleek-parent flex min-h-0 shrink-0 flex-col overflow-hidden rounded-[14px] bg-worktree-sidebar text-worktree-sidebar-foreground',
        collapsed ? 'w-12 py-2' : 'w-[220px]'
      )}
      style={style}
    >
      {collapsed ? (
        <ResearchSideRail />
      ) : (
        <>
          <ResearchNavigation />
          <ResearchWorkspaceShortcut />
        </>
      )}
    </aside>
  )
}
