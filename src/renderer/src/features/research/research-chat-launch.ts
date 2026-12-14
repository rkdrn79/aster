import { parseExecutionHostId } from '../../../../shared/execution-host'
import type { StructuredAgentSessionResumeSource } from '../../../../shared/structured-agent-session-create'
import { isMainWindowUnavailable } from '../../../../shared/research-page-window'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { workspaceKindForWorktreeId } from '../../../../shared/workspace-launch-kind'
import { useAppStore } from '@/store'
import { launchAgentInNewTab, type LaunchAgentInNewTabArgs } from '@/lib/launch-agent-in-new-tab'
import { newAgentLaunchRequestId } from '@/lib/agent-launch-request-id'
import { planAgentSessionLaunch } from '@/lib/agent-session-launch-plan'
import { researchWindowSurfaceTarget } from './research-window-surface'
import { launchResearchChatThroughMainWindow } from './research-window-chat-launch'
import { nameResearchChat } from './research-chat-label'
import { withResearchSkill } from './research-skill-invocation'
import type { ResearchSkill } from './research-skill-pointers'

export type ResearchChatLaunchResult = { sessionId: string } | { error: string }

export type ResearchChatLaunchInput = {
  hostId: string
  workspaceId: string
  agent: TuiAgent
  prompt?: string
  /** The chat's title, so it never comes from the prompt Aster wrote; none lets the chat name itself. */
  label?: string
  /** For chats a Library or Writing pane shows, so the Workbench keeps its own tab. */
  activate?: false
  /** A copy of a conversation the chat takes over, as a branch does. */
  resumeFrom?: Pick<StructuredAgentSessionResumeSource, 'providerSessionId'>
  /** Model by work: the model and effort for a worker Aster starts, as encoded session options.
   *  Never set for the person's own chats, which keep the pick they made. */
  launchPicks?: Readonly<Record<string, string>>
  /** The job's skill: the prompt opens with its explicit call when the host can take it. */
  skill?: ResearchSkill
  /**
   * For a worker nobody has to watch, such as the art director: in a project window, with the main
   * window closed, start the chat from this window instead of failing. This is the window that runs
   * the figure renderer then, so the agent that asked is not left waiting. The host owns the chat;
   * only its tab in this window's copy of the state is lost with the window.
   */
  startHereIfNoMainWindow?: true
}

/** Starts a structured chat tab in the workspace; an optional first prompt is submitted once ready. */
export async function launchResearchChat(
  request: ResearchChatLaunchInput
): Promise<ResearchChatLaunchResult> {
  const { skill, ...rest } = request
  // Why before the window hand-off: the call travels inside the prompt, so the main window needs no skill field.
  const input: ResearchChatLaunchInput = rest.prompt
    ? { ...rest, prompt: withResearchSkill(rest.prompt, { ...rest, skill }) }
    : rest
  const windowTarget = researchWindowSurfaceTarget()
  if (windowTarget) {
    // Why: the main window owns the tabs; a chat made here would vanish with this window's copy.
    const routed = await launchResearchChatThroughMainWindow(windowTarget, input)
    if (!(input.startHereIfNoMainWindow && isMainWindowUnavailable(routed))) {
      return routed
    }
  }
  return launchResearchChatHere(input)
}

async function launchResearchChatHere(
  input: ResearchChatLaunchInput
): Promise<ResearchChatLaunchResult> {
  const host = parseExecutionHostId(input.hostId)
  if (!host) {
    return { error: 'This workspace host cannot start an agent chat.' }
  }
  const common = {
    agent: input.agent,
    worktreeId: input.workspaceId,
    ...(input.activate === false ? { activate: false } : {}),
    ...(input.launchPicks ? { launchPicks: input.launchPicks } : {})
  }
  const prompt = input.prompt
    ? { prompt: input.prompt, promptDelivery: 'auto-submit' as const }
    : {}
  const args: LaunchAgentInNewTabArgs = input.resumeFrom
    ? {
        ...common,
        // Decided here: a chat that takes over a conversation never falls back to a terminal.
        agentSessionLaunchPlan: planAgentSessionLaunch(useAppStore.getState(), {
          requestId: newAgentLaunchRequestId(),
          requestedSurface: 'chat',
          selectedExecutionHostId: host.id,
          agent: input.agent,
          workspace: {
            kind: workspaceKindForWorktreeId(input.workspaceId),
            worktreeId: input.workspaceId
          },
          resumeFrom: { providerSessionId: input.resumeFrom.providerSessionId },
          ...prompt
        })
      }
    : {
        ...common,
        requestId: newAgentLaunchRequestId(),
        requestedSurface: 'chat',
        selectedExecutionHostId: host.id,
        ...prompt
      }
  const result = launchAgentInNewTab(args)
  if (!result?.structuredSettlement) {
    return { error: 'A structured agent chat could not be started. Choose an existing chat.' }
  }
  if (input.label) {
    nameResearchChat(input.workspaceId, result, input.label)
  }
  const settled = await result.structuredSettlement
  if (settled.kind !== 'structured') {
    return { error: 'The agent chat did not become ready. Choose an existing chat or retry.' }
  }
  return { sessionId: settled.sessionId }
}
