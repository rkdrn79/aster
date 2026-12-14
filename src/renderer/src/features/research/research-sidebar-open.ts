import { toast } from 'sonner'
import type { Tab } from '../../../../shared/tab-types'
import type { ResearchWindowPage } from '../../../../shared/research-page-window'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { translate } from '@/i18n/i18n'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import { useCompactDrawer } from '@/app-shell/compact-drawer-store'
import { usePhoneNavigation } from '@/phone-shell/phone-navigation-store'
import { useAppStore } from '@/store'
import { isWebClientLocation } from '@/lib/web-client-location'
import { launchResearchChat } from './research-chat-launch'
import type { ResearchHomeProject, ResearchHomeWorkspace } from './research-home-projects'
import { bindResearchHubChat } from './research-hub-chat'
import {
  enterResearchWorkspace,
  openResearchHome,
  openResearchView,
  selectResearchInsideProject
} from './research-navigation'
import type { ResearchPanelDockLayout, ResearchPanelRequest } from './research-panel-dock-layout'
import { researchPanelFullPage } from './research-panel-full-page'
import { openResearchPanel, researchPanelDockLayout } from './research-panel-dock-store'
import type {
  ResearchSpace,
  ResearchTreeExperiment,
  ResearchTreeWorkbenchAgent,
  ResearchTreeWorkbenchTask
} from './research-sidebar-tree'
import { researchWindowSideId } from './research-window-surface'

/**
 * What a click on a space asks the hub's dock to show, in order. The last request ends up the
 * shown tab. Workbench is the terminal with the file tree beside it as a tab, so the two come
 * together the first time and the terminal alone after that.
 */
export function researchSpacePanelRequests(
  space: ResearchSpace,
  layout: ResearchPanelDockLayout
): ResearchPanelRequest[] {
  switch (space) {
    case 'writing':
      return [{ kind: 'manuscript' }]
    case 'figures':
      return [{ kind: 'figures' }]
    case 'rebuttal':
      return [{ kind: 'rebuttal' }]
    case 'library':
      return [{ kind: 'library' }]
    case 'workbench': {
      const panels = Object.values(layout.panels)
      const hasFiles = panels.some((panel) => panel.kind === 'files')
      const hasTerminal = panels.some((panel) => panel.kind === 'terminal')
      return hasFiles || hasTerminal
        ? [{ kind: 'terminal' }]
        : [{ kind: 'files' }, { kind: 'terminal' }]
    }
  }
}

/** The project window page a space pops out as. */
export function researchSpaceWindowPage(space: ResearchSpace): ResearchWindowPage {
  switch (space) {
    case 'writing':
      return 'research-writing'
    case 'figures':
      return 'research-figures'
    case 'rebuttal':
      return 'research-rebuttal'
    case 'library':
      return 'research-library'
    case 'workbench':
      return 'research-chats'
  }
}

/** The workspace a project opens into: the one on screen when the project is open, else its first. */
export function researchProjectWorkspace(
  project: ResearchHomeProject,
  activeWorkspaceId: string | null
): ResearchHomeWorkspace {
  return project.workspaces.find((entry) => entry.id === activeWorkspaceId) ?? project.workspaces[0]
}

function currentProjectWorkspace(project: ResearchHomeProject): ResearchHomeWorkspace {
  return researchProjectWorkspace(project, useAppStore.getState().activeWorktreeId)
}

/** Shows a project's hub: switches to the project when another is open, and leaves any full page. */
export function openResearchProjectHub(
  workspace: Pick<ResearchHomeWorkspace, 'id' | 'executionHostId'>
): void {
  const state = useAppStore.getState()
  if (!selectResearchInsideProject(state) || state.activeWorktreeId !== workspace.id) {
    // Why: in a side this replaces the side's project; the main column switches in place.
    enterResearchWorkspace(workspace)
  }
  openResearchView('research-hub')
}

function openResearchProjectPage(
  workspace: Pick<ResearchHomeWorkspace, 'id' | 'executionHostId'>,
  view: ReturnType<typeof researchPanelFullPage>
): void {
  if (
    !selectResearchInsideProject(useAppStore.getState()) ||
    useAppStore.getState().activeWorktreeId !== workspace.id
  ) {
    enterResearchWorkspace(workspace)
  }
  openResearchView(view)
}

/** A click on a space: open or focus its panel in the project's hub, which then comes forward. */
export function openResearchSpace(project: ResearchHomeProject, space: ResearchSpace): void {
  if (space === 'workbench' && researchWindowSideId() !== null) {
    // Why: a side has no terminals or file tree; its Workbench is its own chat list.
    openResearchView('terminal')
    return
  }
  const [first] = researchSpacePanelRequests(space, researchPanelDockLayout(project.key))
  if (isWebClientLocation() && first) {
    // Why: a browser or phone has no dock; the page opens as the sidebar's rows always did.
    openResearchProjectPage(currentProjectWorkspace(project), researchPanelFullPage(first.kind))
    return
  }
  for (const request of researchSpacePanelRequests(space, researchPanelDockLayout(project.key))) {
    openResearchPanel(request, { projectKey: project.key })
  }
  openResearchProjectHub(currentProjectWorkspace(project))
}

/** The Experiments row: the Runs panel, which has its own Experiment picker. */
export function openResearchExperiments(project: ResearchHomeProject): void {
  openResearchPanel({ kind: 'runs' }, { projectKey: project.key })
  openResearchProjectHub(currentProjectWorkspace(project))
}

/** One Experiment: its notebook panel, in the workspace the Experiment belongs to. */
export function openResearchExperiment(
  project: ResearchHomeProject,
  experiment: Pick<ResearchTreeExperiment, 'id' | 'name' | 'workspaceId'>
): void {
  if (isWebClientLocation()) {
    // Why: the phone reads an Experiment from its host's catalog on a screen of its own.
    useCompactDrawer.getState().setOpen(false)
    useAppStore.getState().setActiveView('terminal')
    usePhoneNavigation.getState().push({
      kind: 'experiment',
      worktreeId: experiment.workspaceId,
      experiment: experiment.id,
      title: experiment.name,
      subtitle: project.name
    })
    return
  }
  openResearchPanel({ kind: 'experiment', target: experiment.id }, { projectKey: project.key })
  openResearchProjectHub(
    project.workspaces.find((entry) => entry.id === experiment.workspaceId) ??
      currentProjectWorkspace(project)
  )
}

/**
 * A chat bound to an Experiment: its notebook in the dock beside the chat in the hub, as the
 * explorer opened a docked chat beside its notebook.
 */
export function openResearchExperimentChat(
  project: ResearchHomeProject,
  experiment: Pick<ResearchTreeExperiment, 'id' | 'workspaceId'>,
  tab: Tab
): void {
  const workspace =
    project.workspaces.find((entry) => entry.id === experiment.workspaceId) ??
    currentProjectWorkspace(project)
  const scope = hubScope(workspace)
  if (!scope || !tab.entityId) {
    return
  }
  openResearchPanel({ kind: 'experiment', target: experiment.id }, { projectKey: project.key })
  bindResearchHubChat(scope, tab.entityId)
  openResearchProjectHub(workspace)
}

/** A terminal agent: its own Terminal panel in the project's dock, in the workspace it runs in. */
export function openResearchWorkbenchAgent(
  project: ResearchHomeProject,
  agent: Pick<ResearchTreeWorkbenchAgent, 'terminalId' | 'workspaceId'>
): void {
  openResearchPanel({ kind: 'terminal', target: agent.terminalId }, { projectKey: project.key })
  openResearchProjectHub(
    project.workspaces.find((entry) => entry.id === agent.workspaceId) ??
      currentProjectWorkspace(project)
  )
}

/**
 * A delegated task opens where its agent is: a chat in the hub, a terminal as its panel. A task
 * whose tab its host does not list yet has nowhere to go.
 */
export function openResearchWorkbenchTask(
  project: ResearchHomeProject,
  task: Pick<ResearchTreeWorkbenchTask, 'tabId' | 'workspaceId'>
): void {
  const state = useAppStore.getState()
  const tab = state.unifiedTabsByWorktree[task.workspaceId]?.find(
    (entry) => entry.id === task.tabId
  )
  if (!tab) {
    return
  }
  if (tab.contentType === 'agent-session') {
    const workspace =
      project.workspaces.find((entry) => entry.id === task.workspaceId) ??
      currentProjectWorkspace(project)
    const scope = hubScope(workspace)
    if (scope && tab.entityId) {
      bindResearchHubChat(scope, tab.entityId)
      openResearchProjectHub(workspace)
    }
    return
  }
  const terminalId = (state.tabsByWorktree[task.workspaceId] ?? []).find(
    (entry) => entry.id === tab.entityId || entry.id === tab.id
  )?.id
  if (terminalId) {
    openResearchWorkbenchAgent(project, { terminalId, workspaceId: task.workspaceId })
  }
}

function hubScope(
  workspace: ResearchHomeWorkspace
): { hostId: string; workspaceId: string } | null {
  const hostId = getResolvedExecutionHostIdForWorktree(useAppStore.getState(), workspace.id)
  return hostId ? { hostId, workspaceId: workspace.id } : null
}

/** A click on a conversation: the hub of its project shows that chat. */
export function openResearchConversation(project: ResearchHomeProject, tab: Tab): void {
  const workspace = currentProjectWorkspace(project)
  const scope = hubScope(workspace)
  if (!scope || !tab.entityId) {
    return
  }
  bindResearchHubChat(scope, tab.entityId)
  openResearchProjectHub(workspace)
}

/** "New chat" in a project: starts the chat with the picked agent and shows it in that hub. */
export async function startResearchHubChat(
  project: ResearchHomeProject,
  agent: TuiAgent
): Promise<void> {
  const workspace = currentProjectWorkspace(project)
  const scope = hubScope(workspace)
  if (!scope) {
    toast.error(translate('research.hub.noWorkspace', 'Choose a workspace first.'))
    return
  }
  try {
    const result = await launchResearchChat({ ...scope, agent, activate: false })
    if ('error' in result) {
      toast.error(result.error)
      return
    }
    bindResearchHubChat(scope, result.sessionId)
    openResearchProjectHub(workspace)
  } catch (cause) {
    toast.error(
      translate('research.hub.startFailed', 'The chat could not start. {{reason}}', {
        reason: String(cause)
      })
    )
  }
}

/** Home and the two cross-project pages, which leave the open project. */
export function openResearchTreeHome(page: 'home' | 'planning' | 'compute'): void {
  openResearchHome(
    page === 'planning'
      ? 'research-deadlines'
      : page === 'compute'
        ? 'research-compute'
        : 'terminal'
  )
}

/** A side shows one project; only the main window has Home to go to. */
export function researchTreeHasHome(): boolean {
  return researchWindowSideId() === null
}
