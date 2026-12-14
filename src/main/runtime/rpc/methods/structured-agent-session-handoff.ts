// `agentSession.handOff` — continues a chat in a fresh provider session, in the same chat: same
// tab and transcript, a "Handed off" divider, and a seed with the state brief. The UI and the hook
// runtime call it; the turn-end policy runs the same operation on the host.

import { AgentSessionHandOffParamsSchema } from '../../../../shared/agent-session-handoff'
import { defineMethod } from '../core'
import { handOffStructuredAgentSession } from '../../structured-agent-session-handoff'
import { structuredChatHandoffDeps } from '../../structured-agent-session-handoff-install'
import {
  requireInstalledStructuredHost,
  requireStructuredCapability,
  structuredCallerFor
} from './structured-agent-session-gate'

export const STRUCTURED_AGENT_SESSION_HANDOFF_METHODS = [
  defineMethod({
    name: 'agentSession.handOff',
    permission: 'workspace',
    params: AgentSessionHandOffParamsSchema,
    handler: async (params, ctx) => {
      requireStructuredCapability(ctx)
      const host = await requireInstalledStructuredHost(ctx, params.sessionId)
      await host.revealSession(params.sessionId)
      return handOffStructuredAgentSession(
        host,
        structuredCallerFor(ctx),
        {
          sessionId: params.sessionId,
          trigger: 'request',
          ...(params.request ? { request: params.request } : {})
        },
        structuredChatHandoffDeps()
      )
    }
  })
]
