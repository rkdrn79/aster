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
  SquareTerminal,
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
  openResearchProjectFromStore,
  openResearchProjectPage
} from '@/features/research/research-page-shortcuts'
import { openResearchExperiment } from '@/features/research/research-sidebar-open'
import { useResearchRecords } from '@/features/research/research-records-store'
import type { CmdJQuickAction } from './quick-actions'

export type ResearchPaletteInputs = {
  projects: readonly Pick<ResearchHomeProject, 'key' | 'name' | 'workspaces'>[]
  /** The open project's Experiments; empty on the home screen. */
  experiments: readonly { id: string; name: string; workspaceId: string }[]
  insideProject: boolean
  /** The open project; a page opens as a panel of its hub, as the sidebar's rows do. */
  activeProject?: ResearchHomeProject | null
}

function destination(
  id: string,
  title: string,
  description: string,
  icon: LucideIcon,
  keywords: string[],
  go: () => void | Promise<void>
): CmdJQuickAction {
  return {
    id: `research:${id}`,
    kind: 'action',
    title,
    description,
    icon,
    verbKeywords: ['go to', 'open', 'research', ...keywords],
    isAvailable: () => ({ available: true }),
    run: async () => {
      await go()
      return { status: 'ok' }
    }
  }
}

function openSettings(): void {
  const state = useAppStore.getState()
  state.openSettingsTarget({ pane: 'research', repoId: null })
  state.openSettingsPage()
}

/** Marks a destination as one of the rows that head the empty palette. */
function listed(
  action: CmdJQuickAction,
  listKind: NonNullable<CmdJQuickAction['listKind']>,
  tail?: string
): CmdJQuickAction {
  return tail ? { ...action, listKind, tail } : { ...action, listKind }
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
    const open =
      (target: ResearchPageShortcut, fallback: Parameters<typeof openResearchView>[0]) => () => {
        const project = inputs.activeProject ?? openResearchProjectFromStore()
        if (project) {
          openResearchProjectPage(project, target)
        } else {
          openResearchView(fallback)
        }
      }
    const page = (
      id: string,
      title: string,
      description: string,
      icon: LucideIcon,
      keywords: string[],
      target: ResearchPageShortcut,
      fallback: Parameters<typeof openResearchView>[0]
    ): CmdJQuickAction =>
      listed(
        destination(id, title, description, icon, keywords, open(target, fallback)),
        'research-page'
      )
    actions.push(
      page(
        'hub',
        translate('research.tree.chats', 'Chats'),
        translate('research.palette.chats', 'The project’s agent chat, with panels beside it'),
        MessageSquareText,
        ['chat', 'hub', 'agent', 'panels'],
        'chat',
        'research-hub'
      ),
      page(
        'experiments',
        'Experiments',
        translate('research.palette.experiments', 'This project’s Experiments'),
        FlaskConical,
        ['runs'],
        'experiments',
        'research-experiments'
      ),
      page(
        'writing',
        'Writing',
        translate('research.palette.writing', 'The paper and LaTeX source'),
        PenLine,
        ['paper'],
        'writing',
        'research-writing'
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
        'figures',
        'research-figures'
      ),
      page(
        'rebuttal',
        'Rebuttal',
        translate('research.palette.rebuttal', 'Reviews, responses and the rebuttal PDF'),
        MessageSquareReply,
        ['reviews', 'openreview'],
        'rebuttal',
        'research-rebuttal'
      ),
      page(
        'library',
        'Library',
        translate('research.palette.library', 'Papers and reading'),
        BookOpen,
        ['papers', 'read'],
        'library',
        'research-library'
      ),
      page(
        'terminal',
        'Terminal',
        translate('research.palette.terminal', 'Terminal agents beside the chat'),
        SquareTerminal,
        ['terminal', 'workbench', 'agents', 'shell'],
        'terminal',
        'terminal'
      )
    )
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
  return actions
}

/** Research destinations while the Research layout is on; nothing in the Code layout. */
export function useResearchQuickActions(): CmdJQuickAction[] {
  const enabled = useAppStore((state) => state.settings?.researchUiEnabled === true)
  const insideProject = useAppStore(selectResearchInsideProject)
  const workspaceId = useAppStore((state) => state.activeWorktreeId)
  const hostId = useAppStore((state) => getResolvedExecutionHostIdForWorktree(state, workspaceId))
  const activeHostId = useAppStore((state) => state.activeWorkspaceExecutionHostId)
  const document = useResearchRecords((state) => state.document)
  const projects = useResearchHomeProjects()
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
      activeProject: findResearchActiveProject(projects, workspaceId, activeHostId).project
    })
  }, [activeHostId, document, enabled, hostId, insideProject, language, projects, workspaceId])
}
