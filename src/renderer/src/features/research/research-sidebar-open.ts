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
import { reopenResearchHubClosedChat } from './research-hub-chat-reopen'
import { researchHubChatTabList, researchHubClosedChatTabs } from './research-hub-chat-tabs'
import { researchHubTerminalEntry } from './research-hub-open-chats'
import { showResearchHubTerminal } from './research-hub-shown-terminal'
import {
  enterResearchWorkspace,
  openResearchHome,
  openResearchView,
  selectResearchInsideProject
} from './research-navigation'
import type { ResearchPanelRequest } from './research-panel-dock-layout'
import { researchPanelFullPage } from './research-panel-full-page'
import { openResearchPanel } from './research-panel-dock-store'
import type {
  ResearchSpace,
  ResearchTreeExperiment,
  ResearchTreeTerminalAgent,
  ResearchTreeTerminalTask
} from './research-sidebar-tree'
import { researchWindowSideId } from './research-window-surface'

/**
 * What a click on a space asks the hub's dock to show, in order. The last request ends up the
 * shown tab. Terminal opens the terminal panel alone; the file tree is one more panel away.
 */
export function researchSpacePanelRequests(space: ResearchSpace): ResearchPanelRequest[] {
  switch (space) {
    case 'writing':
      return [{ kind: 'manuscript' }]
    case 'figures':
      return [{ kind: 'figures' }]
    case 'rebuttal':
      return [{ kind: 'rebuttal' }]
    case 'library':
      return [{ kind: 'library' }]
    case 'terminal':
      return [{ kind: 'terminal' }]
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
    case 'terminal':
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
  view: Parameters<typeof openResearchView>[0]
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
  if (space === 'terminal' && researchWindowSideId() !== null) {
    // Why: a side has no terminals or file tree; its Terminal row opens its own chat list.
    openResearchView('terminal')
    return
  }
  const [first] = researchSpacePanelRequests(space)
  if (isWebClientLocation() && first) {
    // Why: a browser or phone has no dock; the page opens as the sidebar's rows always did, and
    // its terminal list is the phone's own session list.
    openResearchProjectPage(
      currentProjectWorkspace(project),
      researchPanelFullPage(first.kind) ?? 'terminal'
    )
    return
  }
  for (const request of researchSpacePanelRequests(space)) {
    openResearchPanel(request, { projectKey: project.key })
  }
  openResearchProjectHub(currentProjectWorkspace(project))
}

/** A panel with no sidebar row (the Graph, Project memory): shown in the project's hub dock. */
export function openResearchProjectPanel(
  project: ResearchHomeProject,
  request: ResearchPanelRequest
): void {
  openResearchPanel(request, { projectKey: project.key })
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
export function openResearchTerminalAgent(
  project: ResearchHomeProject,
  agent: Pick<ResearchTreeTerminalAgent, 'terminalId' | 'workspaceId'>
): void {
  // Why first: a terminal opened as a hub tab shows there, as a chat's row shows its tab.
  const workspace = project.workspaces.find((entry) => entry.id === agent.workspaceId)
  const scope = workspace ? hubScope(workspace) : null
  if (
    workspace &&
    scope &&
    researchHubChatTabList(scope)?.includes(researchHubTerminalEntry(agent.terminalId))
  ) {
    showResearchHubTerminal(scope, agent.terminalId)
    openResearchProjectHub(workspace)
    return
  }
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
export function openResearchTerminalTask(
  project: ResearchHomeProject,
  task: Pick<ResearchTreeTerminalTask, 'tabId' | 'workspaceId'>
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
    openResearchTerminalAgent(project, { terminalId, workspaceId: task.workspaceId })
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

/**
 * A click on a closed chat: its project's hub opens, and the chat comes back to its old place in
 * the strip once its host has it again.
 */
export function reopenResearchConversation(project: ResearchHomeProject, sessionId: string): void {
  const workspace = currentProjectWorkspace(project)
  const scope = hubScope(workspace)
  if (!scope) {
    return
  }
  const entry = researchHubClosedChatTabs(scope).find((closed) => closed.sessionId === sessionId)
  openResearchProjectHub(workspace)
  void reopenResearchHubClosedChat(
    scope,
    entry ?? { sessionId, index: researchHubChatTabList(scope)?.length ?? 0 }
  )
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
