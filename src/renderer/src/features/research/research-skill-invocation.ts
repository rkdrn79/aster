import { withAsterSkillInvocation } from '../../../../shared/aster-skill-catalog'
import { parseExecutionHostId } from '../../../../shared/execution-host'
import { lastVerifiedRuntimeStatus } from '../../../../shared/runtime-host-status'
import { ASTER_SKILLS_DELIVERY_CAPABILITY } from '../../../../shared/skill-install-capability'
import { readCachedRuntimeEnvironmentCapability } from '@/runtime/runtime-rpc-client'
import { structuredAgentSessionOwnerForTab } from '@/runtime/structured-agent-session-owner'
import { useAppStore } from '@/store'
import type { ResearchSkill } from './research-skill-pointers'

// Aster's page and worker prompts open with the job's skill call (`/aster-figures` for Claude,
// `$aster-figures` for Codex), the one path that loads a skill for sure. Only on a host that
// installs Aster's skills itself: an older host answers an unknown skill call with an error and
// drops the prompt, so an unknown host gets the prompt as it is.

type CapabilityStatus = { capabilities?: readonly string[] | null }

export type ResearchSkillHostDeps = {
  /** The store's record of a paired host's last status (its capabilities are all the gate reads). */
  runtimeStatus: (
    environmentId: string
  ) =>
    | { status?: CapabilityStatus | null; snapshot?: { status: CapabilityStatus | null } | null }
    | undefined
  cachedCapability: (environmentId: string) => boolean | null
  /** The agent an open chat runs and the host that owns it; null when its tab is gone. */
  chat: (
    workspaceId: string,
    sessionId: string
  ) => { agent: string | null; hostId: string | null } | null
}

const defaultDeps: ResearchSkillHostDeps = {
  runtimeStatus: (environmentId) =>
    useAppStore.getState().runtimeStatusByEnvironmentId.get(environmentId),
  cachedCapability: (environmentId) =>
    readCachedRuntimeEnvironmentCapability(environmentId, ASTER_SKILLS_DELIVERY_CAPABILITY),
  chat: (workspaceId, sessionId) => {
    const state = useAppStore.getState()
    const tab = (state.unifiedTabsByWorktree[workspaceId] ?? []).find(
      (candidate) => candidate.entityId === sessionId
    )
    return tab
      ? {
          agent: tab.agentSessionAgent ?? null,
          hostId: structuredAgentSessionOwnerForTab(state, tab)
        }
      : null
  }
}

/**
 * Whether a skill call may open a prompt for this host: this computer always (its own Aster
 * installs the skills); a paired runtime when it has said it installs them; an SSH or unknown
 * host never, since nothing here tells what its server installs.
 */
export function hostTakesAsterSkillCalls(
  hostId: string,
  deps: ResearchSkillHostDeps = defaultDeps
): boolean {
  const host = parseExecutionHostId(hostId)
  if (host?.kind === 'local') {
    return true
  }
  if (host?.kind !== 'runtime') {
    return false
  }
  if (deps.cachedCapability(host.environmentId) === true) {
    return true
  }
  const status = lastVerifiedRuntimeStatus(deps.runtimeStatus(host.environmentId))
  return status?.capabilities?.includes(ASTER_SKILLS_DELIVERY_CAPABILITY) === true
}

/** A job's prompt with its skill called first, when the host and agent can take the call. */
export function withResearchSkill(
  prompt: string,
  target: { hostId: string; agent: string; skill?: ResearchSkill | null },
  deps: ResearchSkillHostDeps = defaultDeps
): string {
  // Why the slash and dollar check: a message that already opens with a call is the person's own.
  if (
    !target.skill ||
    !prompt.trim() ||
    /^[/$]/.test(prompt.trimStart()) ||
    !hostTakesAsterSkillCalls(target.hostId, deps)
  ) {
    return prompt
  }
  return withAsterSkillInvocation(prompt, target.agent, target.skill)
}

/**
 * A follow-up that starts a new job in an open chat, with that job's skill called first. Codex
 * keeps no skill across turns; Claude keeps one, and calling it again only adds a short note.
 * The chat's own tab names its agent and host; a chat whose tab is gone gets the prompt as it is.
 */
export function withResearchChatSkill(
  prompt: string,
  target: { workspaceId: string; sessionId: string; skill?: ResearchSkill | null },
  deps: ResearchSkillHostDeps = defaultDeps
): string {
  const chat = target.skill ? deps.chat(target.workspaceId, target.sessionId) : null
  return chat?.agent && chat.hostId
    ? withResearchSkill(
        prompt,
        { hostId: chat.hostId, agent: chat.agent, skill: target.skill },
        deps
      )
    : prompt
}
