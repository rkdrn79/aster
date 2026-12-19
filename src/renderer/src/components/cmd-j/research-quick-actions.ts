import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookOpen,
  CalendarClock,
  FlaskConical,
  FolderOpen,
  House,
  MessageSquareReply,
  MessageSquareText,
  PenLine,
  Shapes,
  Server,
  Settings
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAppStore } from '@/store'
import { i18n, translate } from '@/i18n/i18n'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import {
  enterResearchWorkspace,
  openResearchHome,
  openResearchView,
  selectResearchInsideProject
} from '@/features/research/research-navigation'
import {
  findResearchActiveProject,
  useResearchHomeProjects,
  type ResearchHomeProject
} from '@/features/research/research-home-projects'
import type { ResearchPageShortcut } from '@/features/research/research-page-shortcut-order'
import {
  openResearchFolderPage,
  openResearchProjectFromStore,
  openResearchProjectPage
} from '@/features/research/research-page-shortcuts'
import { openResearchExperiment } from '@/features/research/research-sidebar-open'
import { useResearchRecords } from '@/features/research/research-records-store'
import { destination, listed } from './research-quick-action-builders'
import {
  researchPanelDockToggleAction,
  researchProjectPanelActions,
  type ResearchPaletteDock
} from './research-panel-quick-actions'
import { useResearchPanelDockLayout } from '@/features/research/research-panel-dock-store'
import { useResearchExperimentsShown } from '@/features/research/research-experiments-in-view'
import type { CmdJQuickAction } from './quick-actions'

export type ResearchPaletteInputs = {
  projects: readonly Pick<ResearchHomeProject, 'key' | 'name' | 'workspaces'>[]
  /** The open project's Experiments; empty on the home screen. */
  experiments: readonly { id: string; name: string; workspaceId: string }[]
  insideProject: boolean
  /** The open project; a page opens as a panel of its hub, as the sidebar's rows do. */
  activeProject?: ResearchHomeProject | null
  /** The open project's panel dock, when it has panels to fold or unfold. */
  dock?: ResearchPaletteDock | null
  /** Settings › Research › Show Experiments; false leaves out the Experiments pages. */
  showExperiments?: boolean
}

function isExperimentsAction(action: CmdJQuickAction): boolean {
  return action.id === 'research:experiments' || action.id.startsWith('research:experiment:')
}

function openSettings(): void {
  const state = useAppStore.getState()
  state.openSettingsTarget({ pane: 'research', repoId: null })
  state.openSettingsPage()
}

/**
 * ⌘K destinations in the Research layout: pages, projects and the open project's Experiments.
 * Projects and the pages of the open project (the home pages on the home screen) also head the
 * palette while nothing is typed.
 */
export function buildResearchQuickActions(inputs: ResearchPaletteInputs): CmdJQuickAction[] {
  const home = (action: CmdJQuickAction): CmdJQuickAction =>
    inputs.insideProject ? action : listed(action, 'research-page')
  const actions: CmdJQuickAction[] = [
    home(
      destination(
        'home',
        'Home',
        translate('research.palette.home', 'All research projects'),
        House,
        ['projects'],
        () => openResearchHome()
      )
    ),
    home(
      destination(
        'deadlines',
        'Deadlines',
        translate('research.palette.deadlines', 'Conference deadlines'),
        CalendarClock,
        ['conference', 'planning'],
        () => openResearchHome('research-deadlines')
      )
    ),
    home(
      destination(
        'compute',
        'Compute',
        translate('research.palette.compute', 'Hosts and running jobs'),
        Server,
        ['gpu', 'hosts'],
        () => openResearchHome('research-compute')
      )
    ),
    destination(
      'settings',
      translate('research.palette.settingsTitle', 'Research settings'),
      translate('research.palette.settings', 'Defaults for agents, deadlines and Library'),
      Settings,
      ['preferences'],
      openSettings
    )
  ]
  if (inputs.insideProject) {
    const open = (target: ResearchPageShortcut) => () => {
      const project = inputs.activeProject ?? openResearchProjectFromStore()
      if (project) {
        openResearchProjectPage(project, target)
      } else {
        openResearchFolderPage(target)
      }
    }
    const page = (
      id: string,
      title: string,
      description: string,
      icon: LucideIcon,
      keywords: string[],
      target: ResearchPageShortcut
    ): CmdJQuickAction =>
      listed(destination(id, title, description, icon, keywords, open(target)), 'research-page')
    actions.push(
      page(
        'hub',
        translate('research.tree.chats', 'Chats'),
        translate('research.palette.chats', 'The project’s agent chat, with panels beside it'),
        MessageSquareText,
        ['chat', 'hub', 'agent', 'panels'],
        'chat'
      ),
      page(
        'experiments',
        'Experiments',
        translate('research.palette.experiments', 'This project’s Experiments'),
        FlaskConical,
        ['runs'],
        'experiments'
      ),
      page(
        'writing',
        'Writing',
        translate('research.palette.writing', 'The paper and LaTeX source'),
        PenLine,
        ['paper'],
        'writing'
      ),
      page(
        'figures',
        'Figures',
        translate(
          'research.palette.figures',
          'Diagrams and plots for the paper, drawn with the Figure agent'
        ),
        Shapes,
        ['figure', 'diagram', 'excalidraw', 'plot'],
        'figures'
      ),
      page(
        'rebuttal',
        'Rebuttal',
        translate('research.palette.rebuttal', 'Reviews, responses and the rebuttal PDF'),
        MessageSquareReply,
        ['reviews', 'openreview'],
        'rebuttal'
      ),
      page(
        'library',
        'Library',
        translate('research.palette.library', 'Papers and reading'),
        BookOpen,
        ['papers', 'read'],
        'library'
      )
    )
    actions.push(...researchProjectPanelActions(inputs.activeProject))
    if (inputs.dock) {
      actions.push(researchPanelDockToggleAction(inputs.dock))
    }
    for (const experiment of inputs.experiments) {
      actions.push(
        destination(
          `experiment:${experiment.id}`,
          experiment.name,
          'Experiment',
          FlaskConical,
          ['experiment'],
          () => {
            const project = inputs.activeProject ?? openResearchProjectFromStore()
            if (project) {
              openResearchExperiment(project, experiment)
            } else {
              openResearchView('research-experiments')
            }
          }
        )
      )
    }
  }
  for (const project of inputs.projects) {
    const workspace = project.workspaces[0]
    if (workspace) {
      const current = project.key === inputs.activeProject?.key
      actions.push(
        listed(
          destination(
            `project:${project.key}`,
            project.name,
            translate('research.palette.project', 'Research project'),
            FolderOpen,
            ['project'],
            () => enterResearchWorkspace(workspace)
          ),
          'research-project',
          current ? translate('research.palette.current', 'Current') : (workspace.branch ?? '')
        )
      )
    }
  }
  return inputs.showExperiments === false
    ? actions.filter((action) => !isExperimentsAction(action))
    : actions
}

/** Research destinations while the Research layout is on; nothing in the Code layout. */
export function useResearchQuickActions(): CmdJQuickAction[] {
  const enabled = useAppStore((state) => state.settings?.researchUiEnabled === true)
  const showExperiments = useResearchExperimentsShown()
  const insideProject = useAppStore(selectResearchInsideProject)
  const workspaceId = useAppStore((state) => state.activeWorktreeId)
  const hostId = useAppStore((state) => getResolvedExecutionHostIdForWorktree(state, workspaceId))
  const activeHostId = useAppStore((state) => state.activeWorkspaceExecutionHostId)
  const document = useResearchRecords((state) => state.document)
  const projects = useResearchHomeProjects()
  const keybindings = useAppStore((state) => state.keybindings)
  const activeProject = findResearchActiveProject(projects, workspaceId, activeHostId).project
  const projectKey = activeProject?.key ?? workspaceId
  const dockLayout = useResearchPanelDockLayout(projectKey)
  const panelCount = Object.keys(dockLayout.panels).length
  const collapsed = dockLayout.collapsed
  useTranslation()
  const language = i18n.language
  return useMemo(() => {
    // Why: the rows' text is made here, so a language change has to rebuild them.
    void language
    if (!enabled) {
      return []
    }
    const experiments = (document?.experiments ?? []).filter(
      (experiment) =>
        !experiment.archived &&
        experiment.workspaceId === workspaceId &&
        experiment.hostId === hostId
    )
    return buildResearchQuickActions({
      projects,
      experiments,
      insideProject,
      activeProject: findResearchActiveProject(projects, workspaceId, activeHostId).project,
      dock:
        projectKey && panelCount > 0 ? { projectKey, panelCount, collapsed, keybindings } : null,
      showExperiments
    })
  }, [
    showExperiments,
    activeHostId,
    collapsed,
    document,
    enabled,
    hostId,
    insideProject,
    keybindings,
    language,
    panelCount,
    projectKey,
    projects,
    workspaceId
  ])
}
