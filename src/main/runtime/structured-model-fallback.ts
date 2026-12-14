// Aster moves a worker down its model chain itself (plan 4.6-3). oh-my-hermes leaves that to the
// parent agent and admits it gets missed: a child dies on a 400 and reports "completed". Here the host
// watches a routed worker's failed turns; when the provider refused the MODEL (not found, not allowed,
// rate limit, overloaded, out of quota), it puts the chat on the next chain entry and sends the request
// again. Anything else (the prompt, the sign-in, the network) stops with a plain notice: another model
// would not help, and the walk must never loop.

import { effortFor } from '../../shared/model-work-categories'
import { classifyModelRefusal, type ModelRefusal } from '../../shared/model-refusal-classifier'
import {
  ModelCooldowns,
  earliestReturn,
  nextAvailableIndex
} from '../../shared/model-route-cooldown'
import type { AgentSessionModelRouting } from '../../shared/agent-session-model-routing'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../shared/agent-session-journal-types'
import { readAgentJournalTurn } from '../../shared/agent-session-turn-record'
import { readFailedRequest } from './structured-model-fallback-journal'

/** What the router needs of the host: narrow, so a test drives it without a running chat. */
export type ModelFallbackHost = {
  getRouting: (sessionId: string) => AgentSessionModelRouting | null
  /** Writes `next` only while the record is still at `expectedIndex`; false when another writer won. */
  advanceRouting: (
    sessionId: string,
    expectedIndex: number,
    next: AgentSessionModelRouting
  ) => Promise<boolean>
  readJournal: (sessionId: string) => Promise<{
    items: readonly AgentJournalRenderItem[]
    submissions: readonly AgentJournalSubmission[]
  }>
  /** Makes `model` (and `effort`, when given) the chat's pick for its next send. */
  setModel: (sessionId: string, model: string, effort: string | null) => Promise<boolean>
  /** Sends `text` as the next request. `key` makes a retry of the same move replay, not repeat. */
  sendRequest: (sessionId: string, key: string, text: string) => Promise<boolean>
  /** A plain row in the chat. */
  note: (sessionId: string, text: string) => Promise<void>
  /** Appends to the project's route log; never throws. */
  logRoute: (
    sessionId: string,
    record: {
      category: string
      provider: 'claude' | 'codex'
      chosen: string | null
      effort: string | null
      attempt: number
      reason: string
      fallbackOf?: string
      detail?: string
    }
  ) => Promise<void>
  warn: (message: string, fields: { scope: string } & Record<string, unknown>) => void
  now?: () => number
}

const CONTINUE_TEXT = (model: string): string =>
  `The provider refused the model you were using, so Aster switched you to ${model}. Continue the request above from where it stopped. Check the files and Runs before redoing anything.`

/** Plain words for a refusal no other model fixes. */
const NOTICE_WORDS: Readonly<Partial<Record<ModelRefusal['reason'], string>>> = {
  context_overflow: "the request is too long for the model's context window",
  payload_too_large: 'the request is too large for the provider',
  content_policy_blocked: "the provider's content policy refused the request",
  format_error: 'the provider rejected the request itself',
  auth_permanent: 'the agent is not signed in or its sign-in was refused'
}

const REASON_WORDS: Readonly<Partial<Record<ModelRefusal['reason'], string>>> = {
  model_not_found: 'the model was not found',
  model_entitlement: 'this account cannot use the model',
  rate_limit: 'the provider rate-limited the model',
  upstream_rate_limit: 'the provider rate-limited the model',
  billing: 'the account is out of quota for the model',
  overloaded: 'the provider reported the model overloaded'
}

function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export class ModelFallbackRouter {
  readonly cooldowns: ModelCooldowns
  private readonly queues = new Map<string, Promise<void>>()

  constructor(private readonly host: ModelFallbackHost) {
    this.cooldowns = new ModelCooldowns(host.now)
  }

  /** A failed request on a chat. Never throws; moves for one chat run one after another. */
  onFailure(sessionId: string, requestId: string): Promise<void> {
    const run = (this.queues.get(sessionId) ?? Promise.resolve())
      .then(() => this.handle(sessionId, requestId))
      .catch((error: unknown) =>
        this.host.warn('model fallback failed', { scope: 'model-fallback', sessionId, error })
      )
    this.queues.set(sessionId, run)
    void run.finally(() => {
      if (this.queues.get(sessionId) === run) {
        this.queues.delete(sessionId)
      }
    })
    return run
  }

  /** A request on the chat succeeded: the model it ran on is healthy again. */
  onSuccess(sessionId: string): void {
    const routing = this.host.getRouting(sessionId)
    const entry = routing?.chain[routing.index]
    if (routing && entry) {
      this.cooldowns.recovered(routing.provider, entry.model)
    }
  }

  /** After a chat is registered: a first turn may have failed before the router knew the chat. */
  async reconcile(sessionId: string): Promise<void> {
    const routing = this.host.getRouting(sessionId)
    if (!routing || routing.stoppedAt) {
      return
    }
    const { items } = await this.host.readJournal(sessionId)
    for (let index = items.length - 1; index >= 0; index -= 1) {
      const turn = readAgentJournalTurn(items[index].body)
      if (!turn || items[index].agentId) {
        continue
      }
      if (turn.outcome === 'failure' && turn.state !== 'running') {
        await this.onFailure(sessionId, turn.turnId)
      }
      return
    }
  }

  private async handle(sessionId: string, requestId: string): Promise<void> {
    const routing = this.host.getRouting(sessionId)
    if (!routing || routing.stoppedAt !== undefined || routing.handledTurnId === requestId) {
      return
    }
    const { items, submissions } = await this.host.readJournal(sessionId)
    const failed = readFailedRequest(items, submissions, requestId)
    if (!failed) {
      return
    }
    const now = (this.host.now ?? Date.now)()
    const refusal = classifyModelRefusal({
      provider: routing.provider,
      text: failed.text,
      ...(failed.claudeError ? { claudeError: failed.claudeError } : {}),
      ...(failed.codexErrorInfo ? { codexErrorInfo: failed.codexErrorInfo } : {}),
      ...(failed.resetAtMs ? { resetAtMs: failed.resetAtMs } : {}),
      now
    })
    if (refusal.action === 'none') {
      return
    }
    const current = routing.chain[routing.index]
    const base = { category: routing.category, provider: routing.provider, effort: null }
    if (refusal.action === 'notice') {
      await this.stop(sessionId, routing, requestId, undefined)
      await this.host.note(
        sessionId,
        `Aster did not switch models: ${NOTICE_WORDS[refusal.reason] ?? 'the provider refused the request'}. Another model would not fix this.`
      )
      await this.host.logRoute(sessionId, {
        ...base,
        chosen: current.model,
        attempt: routing.index,
        reason: refusal.reason,
        detail: 'notice'
      })
      return
    }
    this.cooldowns.arm(routing.provider, current.model, refusal.reason, refusal.resetAtMs)
    const nextIndex = nextAvailableIndex(
      routing.provider,
      routing.chain,
      routing.index + 1,
      this.cooldowns
    )
    if (nextIndex === -1) {
      await this.stop(sessionId, routing, requestId, now)
      const back = earliestReturn(routing.provider, routing.chain, this.cooldowns)
      await this.host.note(
        sessionId,
        `No model left for ${routing.category} work: every model in the chain was refused (last: ${current.model}, ${REASON_WORDS[refusal.reason] ?? refusal.reason}).${back ? ` The soonest one is usable again around ${clock(back)}.` : ''} Change the chain in Settings, Model by work, or send the request again later.`
      )
      await this.host.logRoute(sessionId, {
        ...base,
        chosen: null,
        attempt: routing.chain.length,
        reason: refusal.reason,
        fallbackOf: current.model,
        detail: 'exhausted'
      })
      return
    }
    const next = routing.chain[nextIndex]
    const wrote = await this.host.advanceRouting(sessionId, routing.index, {
      ...routing,
      index: nextIndex,
      handledTurnId: requestId
    })
    if (!wrote) {
      return
    }
    const effort = effortFor({ model: next.model, chainEffort: next.effort }).effort
    const moved =
      (await this.host.setModel(sessionId, next.model, effort)) &&
      (await this.host.sendRequest(
        sessionId,
        `${requestId}:${String(nextIndex)}`,
        failed.userText && !failed.didWork ? failed.userText : CONTINUE_TEXT(next.model)
      ))
    await this.host.logRoute(sessionId, {
      ...base,
      chosen: next.model,
      effort,
      attempt: nextIndex,
      reason: refusal.reason,
      fallbackOf: current.model
    })
    await this.host.note(
      sessionId,
      moved
        ? `Aster moved this worker from ${current.model} to ${next.model}: ${REASON_WORDS[refusal.reason] ?? refusal.reason}.`
        : `Aster could not move this worker from ${current.model} to ${next.model}; send the request again.`
    )
  }

  private async stop(
    sessionId: string,
    routing: AgentSessionModelRouting,
    requestId: string,
    stoppedAt: number | undefined
  ): Promise<void> {
    // A notice only marks the failure seen; the walk ends (`stoppedAt`) when the chain ran out.
    await this.host.advanceRouting(sessionId, routing.index, {
      ...routing,
      handledTurnId: requestId,
      ...(stoppedAt === undefined ? {} : { stoppedAt })
    })
  }
}
