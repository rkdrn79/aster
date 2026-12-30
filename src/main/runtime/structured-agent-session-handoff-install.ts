// Wires the long-chat policy into a runtime's chat host: the turn-end policy with its summary and
// handoff, and the deps the `agentSession.handOff` method shares with it.

import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import {
  handOffStructuredAgentSession,
  structuredChatDirectory,
  type StructuredAgentSessionHandoffDeps
} from './structured-agent-session-handoff'
import { StructuredAgentSessionHandoffPolicy } from './structured-agent-session-handoff-policy'
import {
  compactStructuredAgentSession,
  structuredChatCanCompact
} from './structured-agent-session-auto-compact'

export type StructuredChatHandoffRuntimeDeps = {
  /** The Token saving settings as saved now. */
  readSettings: () => unknown
  readWatches?: () => Promise<readonly unknown[] | null>
}

let installedDeps: StructuredAgentSessionHandoffDeps = {}
const installedHosts = new WeakSet<StructuredAgentSessionHost>()

/** What the handoff method passes, the same as the policy's. */
export function structuredChatHandoffDeps(): StructuredAgentSessionHandoffDeps {
  return installedDeps
}

/** The policy's sends and clears, scoped apart from any client's operation ledger. */
export function chatHandoffPolicyCaller(sessionId: string) {
  return { callerKey: `trusted-local:chat-handoff:${sessionId}` }
}

/** Once per host, which it lives as long as; the returned dispose drops the turn-end subscription. */
export function installStructuredChatHandoff(
  host: StructuredAgentSessionHost,
  deps: StructuredChatHandoffRuntimeDeps
): () => void {
  if (installedHosts.has(host)) {
    return () => {}
  }
  installedHosts.add(host)
  installedDeps = deps.readWatches ? { readWatches: deps.readWatches } : {}
  const policy = new StructuredAgentSessionHandoffPolicy(host, {
    readSettings: deps.readSettings,
    chatDirectory: (sessionId) => structuredChatDirectory(host, sessionId),
    handOff: (sessionId) =>
      handOffStructuredAgentSession(
        host,
        chatHandoffPolicyCaller(sessionId),
        { sessionId, trigger: 'policy' },
        installedDeps
      ),
    canCompact: (sessionId) => structuredChatCanCompact(host, sessionId),
    compact: (sessionId, mark) =>
      compactStructuredAgentSession(host, chatHandoffPolicyCaller(sessionId), { sessionId, mark }),
    onDecision: (sessionId, decision, changes) => {
      if (decision.act) {
        const verb = decision.action === 'handoff' ? 'handing off' : 'summarizing'
        console.info(`[chat-handoff] ${verb}`, sessionId, decision.fraction, changes.join('; '))
      }
    }
  })
  return policy.install()
}
