import { defineMethod } from '../core'
import { ResearchModelRegisterParams } from '../../../../shared/rpc-contract/research-model-params'
import { isAgentSessionModelRouting } from '../../../../shared/agent-session-model-routing'
import { getStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/structured-agent-session-registry'
import { registerModelRoute } from '../../structured-model-fallback-install'

export const RESEARCH_MODEL_METHODS = [
  defineMethod({
    // Why workspace: the same read the CLI already makes of this host's settings.
    name: 'researchModel.userChains',
    permission: 'workspace',
    params: null,
    handler: (_params, { runtime }) => ({
      categories: runtime.requireStore().getSettings().researchModelChains ?? {}
    })
  }),
  defineMethod({
    // Why workspace: it annotates a chat in a workspace the caller already runs agents in.
    name: 'researchModel.register',
    permission: 'workspace',
    params: ResearchModelRegisterParams,
    handler: async (params, { runtime }) => {
      await runtime.ensureStructuredAgentSessionHost()
      const host = getStructuredAgentSessionHost()
      if (!host) {
        return { ok: false as const, reason: 'chat_host_not_running' }
      }
      const routing = {
        category: params.category,
        provider: params.provider,
        chain: params.chain,
        index: params.index ?? 0
      }
      if (!isAgentSessionModelRouting(routing)) {
        return { ok: false as const, reason: 'invalid_routing' }
      }
      return registerModelRoute(host, params.sessionId, routing)
    }
  })
]
