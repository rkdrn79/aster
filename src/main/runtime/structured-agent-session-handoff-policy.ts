// The automatic long-chat step: at each turn end, a chat whose context passed the user's point and
// whose turn crossed a task boundary (a harness record changed) summarizes itself in place (the
// default) or hands off to a fresh session, as the person chose. The numbers and guards are
// shared/chat-handoff-policy's; this reads the facts and acts.

import type { AgentSessionAutoCompactMark } from '../../shared/agent-session-auto-compact'
import type { AgentSessionHandOffResult } from '../../shared/agent-session-handoff'
import type { AgentJournalRenderItem } from '../../shared/agent-session-journal-types'
import {
  afterLongChatAction,
  CONTEXT_TRIM_FRACTION,
  contextFraction,
  decideChatHandoff,
  INITIAL_CHAT_HANDOFF_POLICY_STATE,
  longChatPlan,
  noteChatHandoffTurn,
  type ChatHandoffDecision,
  type ChatHandoffPolicyState,
  type LongChatPlan
} from '../../shared/chat-handoff-policy'
import type { AgentSessionTurnCompletionEvent } from '../../shared/agent-session-wire'
import { selectStructuredAgentContextUsage } from '../../shared/structured-agent-session-context-usage'
import { isStructuredAgentSessionCommandTurnId } from '../../shared/structured-agent-session-command-turn-identity'
import {
  researchStateChanges,
  researchStateFingerprint,
  researchStateProjectRoot,
  type ResearchStateFingerprint
} from '../../research-harness/research-state-brief.mjs'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import type { AgentSessionAutoCompactResult } from './structured-agent-session-auto-compact'
import { isPersonRequest } from './structured-agent-session-handoff-seed'

type PolicySession = {
  state: ChatHandoffPolicyState
  /** The harness records as of the last turn end read in the band; null below it. */
  fingerprint: ResearchStateFingerprint | null
  /** The person's newest message when Aster last acted; a newer one resets the in-a-row count. */
  personSequenceAtAction: number
  running: boolean
}

export type StructuredAgentSessionHandoffPolicyDeps = {
  /** The Token saving settings as saved now (`claudeTokenSaving`). */
  readSettings: () => unknown
  /** The chat's folder on this host. */
  chatDirectory: (sessionId: string) => Promise<string | null>
  handOff: (sessionId: string) => Promise<AgentSessionHandOffResult>
  /** Whether the chat's agent summarizes on request; one that cannot is left to its own limit. */
  canCompact: (sessionId: string) => boolean
  compact: (
    sessionId: string,
    mark: AgentSessionAutoCompactMark
  ) => Promise<AgentSessionAutoCompactResult>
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

/** The sequence of the person's newest message; -1 with none. */
function latestPersonSequence(items: readonly AgentJournalRenderItem[]): number {
  return items.findLast(isPersonRequest)?.sequence ?? -1
}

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

  /** Never blocks the feed: the journal commit that emitted this must finish before a clear. A
   *  turn that ends on a question to the person, or a summary's own turn, is no task's end. */
  observe(event: AgentSessionTurnCompletionEvent): void {
    if (
      event.type !== 'completion' ||
      event.completion.awaitingUser ||
      isStructuredAgentSessionCommandTurnId(event.completion.turnId)
    ) {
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
    const plan = longChatPlan(settings)
    const session = this.sessions.get(sessionId) ?? {
      state: INITIAL_CHAT_HANDOFF_POLICY_STATE,
      fingerprint: null,
      personSequenceAtAction: -1,
      running: false
    }
    this.sessions.set(sessionId, session)
    // "Leave it to the agent", or an agent with no summary of its own to ask for: never a handoff
    // the person did not choose.
    if (
      plan === null ||
      session.running ||
      (plan.action === 'compact' && !this.deps.canCompact(sessionId))
    ) {
      return null
    }
    session.running = true
    try {
      const { items } = await this.host.journalSnapshot(sessionId)
      const usage = selectStructuredAgentContextUsage(items)
      const personSequence = latestPersonSequence(items)
      const facts = {
        usedTokens: usage?.usedTokens ?? null,
        windowTokens: usage?.windowTokens ?? null,
        crossedTaskBoundary: false,
        answeredPerson: personSequence > session.personSequenceAtAction
      }
      const fraction = contextFraction(facts)
      // Records are read only near the point, so a small chat costs nothing at its turn ends.
      if (fraction !== null && fraction >= Math.min(CONTEXT_TRIM_FRACTION, plan.threshold)) {
        const changes = await this.taskBoundaries(sessionId, session)
        facts.crossedTaskBoundary = changes.length > 0
        session.state = noteChatHandoffTurn(session.state, facts)
        const decision = decideChatHandoff(settings, session.state, facts)
        this.deps.onDecision?.(sessionId, decision, changes)
        if (decision.act && (await this.act(sessionId, decision, plan))) {
          session.state = afterLongChatAction(session.state)
          session.personSequenceAtAction = personSequence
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

  /** Whether the summary started or the handoff happened; a refusal (work in flight) acts later. */
  private async act(
    sessionId: string,
    decision: Extract<ChatHandoffDecision, { act: true }>,
    plan: LongChatPlan
  ): Promise<boolean> {
    if (decision.action === 'handoff') {
      return (await this.deps.handOff(sessionId)).handedOff
    }
    const mark = {
      contextPercent: Math.round(decision.fraction * 100),
      thresholdPercent: Math.round(plan.threshold * 100)
    }
    return (await this.deps.compact(sessionId, mark)).compacted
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
