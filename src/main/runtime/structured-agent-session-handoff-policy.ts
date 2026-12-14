// The automatic handoff: at each turn end, a chat whose context passed the user's point and whose
// turn crossed a task boundary (a harness record changed) hands off before the next send. The
// numbers and guards are shared/chat-handoff-policy's; this reads the facts and acts.

import type { AgentSessionHandOffResult } from '../../shared/agent-session-handoff'
import {
  afterChatHandoff,
  CONTEXT_TRIM_FRACTION,
  chatHandoffThreshold,
  contextFraction,
  decideChatHandoff,
  INITIAL_CHAT_HANDOFF_POLICY_STATE,
  noteChatHandoffTurn,
  type ChatHandoffDecision,
  type ChatHandoffPolicyState
} from '../../shared/chat-handoff-policy'
import type { AgentSessionTurnCompletionEvent } from '../../shared/agent-session-wire'
import { selectStructuredAgentContextUsage } from '../../shared/structured-agent-session-context-usage'
import {
  researchStateChanges,
  researchStateFingerprint,
  researchStateProjectRoot,
  type ResearchStateFingerprint
} from '../../research-harness/research-state-brief.mjs'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import { readHandoffRequests } from './structured-agent-session-handoff-seed'

type PolicySession = {
  state: ChatHandoffPolicyState
  /** The harness records as of the last turn end read in the band; null below it. */
  fingerprint: ResearchStateFingerprint | null
  running: boolean
}

export type StructuredAgentSessionHandoffPolicyDeps = {
  /** The Token saving settings as saved now (`claudeTokenSaving`). */
  readSettings: () => unknown
  /** The chat's folder on this host. */
  chatDirectory: (sessionId: string) => Promise<string | null>
  handOff: (sessionId: string) => Promise<AgentSessionHandOffResult>
  /** The research project holding a folder, and its record fingerprint; the bundled harness's
   *  by default. */
  projectRoot?: (directory: string | null) => Promise<string | null>
  fingerprint?: (project: string) => Promise<ResearchStateFingerprint>
  onDecision?: (sessionId: string, decision: ChatHandoffDecision, changes: string[]) => void
}

export type StructuredAgentSessionHandoffPolicyHost = Pick<
  StructuredAgentSessionHost,
  'subscribeTurnCompletions' | 'journalSnapshot'
>

export class StructuredAgentSessionHandoffPolicy {
  private readonly sessions = new Map<string, PolicySession>()

  constructor(
    private readonly host: StructuredAgentSessionHandoffPolicyHost,
    private readonly deps: StructuredAgentSessionHandoffPolicyDeps
  ) {}

  install(): () => void {
    return this.host.subscribeTurnCompletions({
      id: 'host-chat-handoff',
      emit: (event) => this.observe(event)
    })
  }

  /** Never blocks the feed: the journal commit that emitted this must finish before a clear. */
  observe(event: AgentSessionTurnCompletionEvent): void {
    if (event.type !== 'completion' || event.completion.awaitingUser) {
      return
    }
    const { sessionId } = event.completion
    setTimeout(() => {
      void this.evaluate(sessionId).catch((error: unknown) =>
        console.warn('[chat-handoff] the turn-end check failed', sessionId, error)
      )
    }, 0)
  }

  async evaluate(sessionId: string): Promise<ChatHandoffDecision | null> {
    const settings = this.deps.readSettings()
    const threshold = chatHandoffThreshold(settings)
    const session = this.sessions.get(sessionId) ?? {
      state: INITIAL_CHAT_HANDOFF_POLICY_STATE,
      fingerprint: null,
      running: false
    }
    this.sessions.set(sessionId, session)
    if (threshold === null || session.running) {
      return null
    }
    session.running = true
    try {
      const { items } = await this.host.journalSnapshot(sessionId)
      const usage = selectStructuredAgentContextUsage(items)
      const facts = {
        usedTokens: usage?.usedTokens ?? null,
        windowTokens: usage?.windowTokens ?? null,
        crossedTaskBoundary: false,
        answeredPerson: readHandoffRequests(items).last?.fromPerson ?? false
      }
      const fraction = contextFraction(facts)
      // Records are read only near the point, so a small chat costs nothing at its turn ends.
      if (fraction !== null && fraction >= Math.min(CONTEXT_TRIM_FRACTION, threshold)) {
        const changes = await this.taskBoundaries(sessionId, session)
        facts.crossedTaskBoundary = changes.length > 0
        session.state = noteChatHandoffTurn(session.state, facts)
        const decision = decideChatHandoff(settings, session.state, facts)
        this.deps.onDecision?.(sessionId, decision, changes)
        if (decision.handOff) {
          const result = await this.deps.handOff(sessionId)
          if (result.handedOff) {
            session.state = afterChatHandoff(session.state)
          }
        }
        return decision
      }
      session.fingerprint = null
      session.state = noteChatHandoffTurn(session.state, facts)
      return decideChatHandoff(settings, session.state, facts)
    } finally {
      session.running = false
    }
  }

  private async taskBoundaries(sessionId: string, session: PolicySession): Promise<string[]> {
    const project = await (this.deps.projectRoot ?? researchStateProjectRoot)(
      await this.deps.chatDirectory(sessionId)
    )
    if (!project) {
      return []
    }
    const next = await (this.deps.fingerprint ?? researchStateFingerprint)(project)
    const changes = researchStateChanges(session.fingerprint, next)
    session.fingerprint = next
    return changes
  }

  forget(sessionId: string): void {
    this.sessions.delete(sessionId)
  }
}
