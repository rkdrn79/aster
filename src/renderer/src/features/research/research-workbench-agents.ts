import type { ExecutionHostId } from '../../../../shared/execution-host'
import type {
  ResearchDelegationRecord,
  ResearchDocument
} from '../../../../shared/research/research-records'
import type { Tab } from '../../../../shared/tab-types'
import type { TerminalTab } from '../../../../shared/terminal-tab-types'
import { researchBackgroundTabIsHidden } from './research-background-tab'
import {
  collectProjectAgentGroups,
  type ResearchAgentWorkspace
} from './research-project-agent-groups'

/** A terminal of a workspace, as the old Terminal space listed it. */
export type ResearchWorkbenchTerminal = {
  /** The unified tab's id. */
  id: string
  /** The terminal tab a hub tab or the Terminal panel is pointed at. */
  terminalId: string
  label: string
  workspaceId: string
  hostId: string | null
}

export type ResearchWorkbenchTerminalGroup = {
  workspaceId: string
  hostId: string | null
  name: string
  branch: string | null
  agents: readonly ResearchWorkbenchTerminal[]
}

function tabLabel(tab: Tab): string {
  return tab.customLabel ?? tab.aiVaultTitle?.title ?? tab.label
}

/** The terminal tab behind an agent's unified tab, which the Terminal panel is pointed at. */
function terminalIdOf(tab: Tab, terminals: readonly TerminalTab[]): string | null {
  return terminals.find((entry) => entry.id === tab.entityId || entry.id === tab.id)?.id ?? null
}

/**
 * The live terminal agents of a project, and the other terminals named in `hubTerminalIds`,
 * grouped by workspace as the old Workbench list had them. A delegated task stays out until it was
 * promoted to the Workbench, and a worker an orchestrating agent started is listed under its
 * parent, not here; a pinned worker stays. Agent chats are not here: they are the project's chats.
 */
export function researchWorkbenchAgentGroups(input: {
  workspaces: readonly ResearchAgentWorkspace[]
  unifiedTabsByWorktree: Readonly<Record<string, readonly Tab[]>>
  terminalTabsByWorktree: Readonly<Record<string, readonly TerminalTab[]>>
  resolveHost: (workspaceId: string) => ExecutionHostId | null
  records: ResearchDocument | null
  /** Slack tasks the remote host reported; they hide or show their tab the same way. */
  slackTasks: readonly ResearchDelegationRecord[]
  workerTabIds: ReadonlySet<string>
  /** Terminals listed beside the agents though no agent runs in them. */
  hubTerminalIds?: ReadonlySet<string>
}): ResearchWorkbenchTerminalGroup[] {
  return collectProjectAgentGroups(
    input.workspaces,
    input.unifiedTabsByWorktree,
    input.terminalTabsByWorktree,
    input.resolveHost,
    input.hubTerminalIds
  ).map((group) => {
    const terminals = input.terminalTabsByWorktree[group.workspace.id] ?? []
    const agents: ResearchWorkbenchTerminal[] = []
    for (const tab of group.tabs) {
      if (tab.contentType !== 'terminal' || tab.viewMode === 'chat') {
        continue
      }
      const terminalId = terminalIdOf(tab, terminals)
      if (
        !terminalId ||
        researchBackgroundTabIsHidden(input.records, tab, group.hostId, input.slackTasks) ||
        (input.workerTabIds.has(tab.id) && tab.isPinned !== true)
      ) {
        continue
      }
      agents.push({
        id: tab.id,
        terminalId,
        label: tabLabel(tab),
        workspaceId: group.workspace.id,
        hostId: group.hostId
      })
    }
    return {
      workspaceId: group.workspace.id,
      hostId: group.hostId,
      name: group.workspace.name,
      branch: group.workspace.branch,
      agents
    }
  })
}
