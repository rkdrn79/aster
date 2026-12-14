import type {
  AgentSessionHandOffParams,
  AgentSessionHandOffResult
} from '../../../shared/agent-session-handoff'
import { STRUCTURED_AGENT_SESSION_HANDOFF_RUNTIME_CAPABILITY } from '../../../shared/structured-agent-session-surface-capabilities'
import type { RuntimeClientTarget } from '../../../shared/runtime-client-target'
import { callRuntimeRpc } from './runtime-rpc-client'
import { runtimeTargetSupportsCapability } from './structured-agent-session-branch-client'

/** Whether the chat's host can hand a chat off (`agentSession.handOff`). */
export function supportsStructuredAgentSessionHandoff(
  target: RuntimeClientTarget
): Promise<boolean> {
  return runtimeTargetSupportsCapability(
    target,
    STRUCTURED_AGENT_SESSION_HANDOFF_RUNTIME_CAPABILITY
  )
}

/** Continues the chat in a fresh provider session, seeded with the state brief. Call only after
 *  `supportsStructuredAgentSessionHandoff`; a failed call rejects. */
export function handOffStructuredAgentSession(
  target: RuntimeClientTarget,
  params: AgentSessionHandOffParams
): Promise<AgentSessionHandOffResult> {
  // The host builds the brief, stops the agent and starts the fresh one before it answers.
  return callRuntimeRpc<AgentSessionHandOffResult>(target, 'agentSession.handOff', params, {
    timeoutMs: 120_000
  })
}
