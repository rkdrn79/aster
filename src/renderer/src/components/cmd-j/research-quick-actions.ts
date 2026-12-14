import { useMemo } from 'react'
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

/** ⌘K destinations in the Research layout: pages, projects and the open project's Experiments. */
export function buildResearchQuickActions(inputs: ResearchPaletteInputs): CmdJQuickAction[] {
  const actions: CmdJQuickAction[] = [
    destination('home', 'Home', 'All research projects', House, ['projects'], () =>
      openResearchHome()
    ),
    destination(
      'deadlines',
      'Deadlines',
      'Conference deadlines',
      CalendarClock,
      ['conference', 'planning'],
      () => openResearchHome('research-deadlines')
    ),
    destination('compute', 'Compute', 'Hosts and running jobs', Server, ['gpu', 'hosts'], () =>
      openResearchHome('research-compute')
    ),
    destination(
      'settings',
      'Research settings',
      'Defaults for agents, deadlines and Library',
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
    actions.push(
      destination(
        'hub',
        'Chat',
        'The project’s agent chat, with panels beside it',
        MessageSquareText,
        ['hub', 'agent', 'panels'],
        open('chat', 'research-hub')
      ),
      destination(
        'experiments',
        'Experiments',
        'This project’s Experiments',
        FlaskConical,
        ['runs'],
        open('experiments', 'research-experiments')
      ),
      destination(
        'writing',
        'Writing',
        'The paper and LaTeX source',
        PenLine,
        ['paper'],
        open('writing', 'research-writing')
      ),
      destination(
        'figures',
        'Figures',
        'Diagrams and plots for the paper, drawn with the Figure agent',
        Shapes,
        ['figure', 'diagram', 'excalidraw', 'plot'],
        open('figures', 'research-figures')
      ),
      destination(
        'rebuttal',
        'Rebuttal',
        'Reviews, responses and the rebuttal PDF',
        MessageSquareReply,
        ['reviews', 'openreview'],
        open('rebuttal', 'research-rebuttal')
      ),
      destination(
        'library',
        'Library',
        'Papers and reading',
        BookOpen,
        ['papers', 'read'],
        open('library', 'research-library')
      ),
      destination(
        'terminal',
        'Terminal',
        'Terminal agents beside the chat',
        SquareTerminal,
        ['terminal', 'workbench', 'agents', 'shell'],
        open('terminal', 'terminal')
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
      actions.push(
        destination(
          `project:${project.key}`,
          project.name,
          'Research project',
          FolderOpen,
          ['project'],
          () => enterResearchWorkspace(workspace)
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
  return useMemo(() => {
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
  }, [activeHostId, document, enabled, hostId, insideProject, projects, workspaceId])
}
