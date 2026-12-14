import { checkAgentLaunchModelPreferences } from '../../../../shared/agent-launch-model-preferences'
import { narrowStructuredLaunchSeedOptions } from '../../../../shared/native-chat-session-option-defaults'
import type { ModelRoute, ModelWorkCategory } from '../../../../shared/model-work-categories'
import type { TuiAgent } from '../../../../shared/tui-agent'
import {
  launchResearchChat,
  type ResearchChatLaunchInput,
  type ResearchChatLaunchResult
} from './research-chat-launch'
import {
  projectOwnerFor,
  registerWorkerRoute,
  resolveWorkerRoute,
  reviewerProviderForHost
} from './research-model-route'
import type { ProjectFileOwner } from './research-project-files'

// Workers are chats Aster starts on its own: the art director, a simulated reviewer, background agents.
// Each names its kind of work, and the model comes from the chain for it (Settings, then the project
// file, then Aster's defaults). A chat the person starts keeps the model they picked; those never come
// through here.

export type RoutedResearchChatInput = Omit<ResearchChatLaunchInput, 'launchPicks'> & {
  category: ModelWorkCategory
  /** The agent that wrote the work this worker reviews; the worker then uses another provider when
   *  one is set up. */
  reviewOf?: TuiAgent
  /** The project folder, whose chain file may override Settings; the workspace's own when absent. */
  owner?: ProjectFileOwner | null
}

/** A worker's launch result, with the agent it actually started on. */
export type RoutedResearchChatResult = ResearchChatLaunchResult & { agent: TuiAgent }

/** The model and effort as the chat's launch carries them, checked against the agent's own catalog. */
export function launchPicksFor(
  agent: TuiAgent,
  route: Pick<ModelRoute, 'model' | 'effort'>
): Record<string, string> | undefined {
  if (!route.model) {
    return undefined
  }
  for (const effort of route.effort ? [route.effort, undefined] : [undefined]) {
    const checked = checkAgentLaunchModelPreferences({
      agent,
      model: route.model,
      ...(effort ? { effort } : {})
    })
    if ('preferences' in checked) {
      return narrowStructuredLaunchSeedOptions(checked.preferences)
    }
  }
  return undefined
}

/**
 * Starts a worker chat on the model its kind of work gets, then tells the host which chain it is on so
 * a refused model moves to the next entry. Falls back to a plain launch, on the person's saved pick,
 * when the agent is not Claude or Codex or no model resolves: a worker must never fail to start over this.
 */
export async function launchRoutedResearchChat(
  input: RoutedResearchChatInput
): Promise<RoutedResearchChatResult> {
  const { category, reviewOf, owner, ...launch } = input
  const agent: TuiAgent = reviewOf
    ? (await reviewerProviderForHost(reviewOf, launch.hostId)).provider
    : launch.agent
  if (agent !== 'claude' && agent !== 'codex') {
    return { ...(await launchResearchChat(launch)), agent }
  }
  const route = await resolveWorkerRoute({
    category,
    provider: agent,
    owner: owner ?? projectOwnerFor(launch.workspaceId)
  }).catch(() => null)
  const launchPicks = route && !route.exhausted ? launchPicksFor(agent, route) : undefined
  const launched = await launchResearchChat({
    ...launch,
    agent,
    ...(launchPicks ? { launchPicks } : {})
  })
  if (route && launchPicks && 'sessionId' in launched) {
    void registerWorkerRoute({
      hostId: launch.hostId,
      sessionId: launched.sessionId,
      route,
      chain: route.entries
    })
  }
  return { ...launched, agent }
}
