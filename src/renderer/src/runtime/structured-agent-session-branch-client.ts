import {
  isAgentSessionBranchResult,
  type AgentSessionBranchParams,
  type AgentSessionBranchResult
} from '../../../shared/agent-session-branch'
import { STRUCTURED_AGENT_SESSION_BRANCH_RUNTIME_CAPABILITY } from '../../../shared/protocol-version'
import type { RuntimeClientTarget } from '../../../shared/runtime-client-target'
import { callRuntimeRpc, runtimeEnvironmentSupportsCapability } from './runtime-rpc-client'
import {
  ensureLocalRuntimeCapabilities,
  readLocalRuntimeCapabilitiesOrUnknown
} from './local-runtime-capabilities'

/** Whether the chat's host can copy a conversation for a branch (`agentSession.prepareBranch`).
 *  An unknown answer is no: a host that never said so is not asked. */
export function supportsStructuredAgentSessionBranch(
  target: RuntimeClientTarget
): Promise<boolean> {
  return runtimeTargetSupportsCapability(target, STRUCTURED_AGENT_SESSION_BRANCH_RUNTIME_CAPABILITY)
}

/** The same, telling a server that did not answer (`unreachable`) from one too old to branch, so
 *  the person is not sent to update a server that is only disconnected. */
export async function structuredAgentSessionBranchSupport(
  target: RuntimeClientTarget
): Promise<'supported' | 'unsupported' | 'unreachable'> {
  if (target.kind === 'local') {
    return (await supportsStructuredAgentSessionBranch(target)) ? 'supported' : 'unsupported'
  }
  try {
    return (await runtimeEnvironmentSupportsCapability(
      target.environmentId,
      STRUCTURED_AGENT_SESSION_BRANCH_RUNTIME_CAPABILITY
    ))
      ? 'supported'
      : 'unsupported'
  } catch {
    return 'unreachable'
  }
}

/** Whether the target's host advertises `capability`; unknown or unreachable reads as no. */
export async function runtimeTargetSupportsCapability(
  target: RuntimeClientTarget,
  capability: string
): Promise<boolean> {
  try {
    if (target.kind === 'local') {
      const capabilities =
        readLocalRuntimeCapabilitiesOrUnknown() ?? (await ensureLocalRuntimeCapabilities())
      return capabilities?.includes(capability) === true
    }
    return await runtimeEnvironmentSupportsCapability(target.environmentId, capability)
  } catch {
    return false
  }
}

/** The host's copy of a chat's conversation for a branch. Call only after
 *  `supportsStructuredAgentSessionBranch`; a failed call rejects. */
export async function prepareStructuredAgentSessionBranch(
  target: RuntimeClientTarget,
  params: AgentSessionBranchParams
): Promise<AgentSessionBranchResult> {
  const result = await callRuntimeRpc<unknown>(target, 'agentSession.prepareBranch', params, {
    // Codex starts a short-lived app-server to make the copy.
    timeoutMs: 120_000
  })
  if (!isAgentSessionBranchResult(result)) {
    throw new Error('The host answered the branch in a form this version cannot read.')
  }
  return result
}
