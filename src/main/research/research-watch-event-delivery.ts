/**
 * What a pass does with each fired event of a watch: try it, retry it, give up on it, and tell the
 * person when it is stuck. Pending events retry for a day; a refusal no retry can change fails
 * them at once. An event only an older build tried (whose chat operation ids every chat host
 * refused) gets one more try under a valid id, once.
 */

import type { ResearchWatch, ResearchWatchEvent } from '../../shared/research/research-run-watch'
import { researchWatchParkedNeedsPass } from '../../shared/research/research-watch-parked'
import {
  deliverResearchWatchMessage,
  formatResearchWatchDelivery,
  notifyResearchWatchEvent,
  researchWatchNoticeTag,
  researchWatchTitle,
  type ResearchWatchDeliveryResult,
  type ResearchWatchRuntime
} from './research-run-watch-delivery'
import {
  researchWatchOperationId,
  type ResearchWatchChatDelivery
} from './research-watch-chat-delivery'
import { withResearchWatchHandover } from './research-watch-handover'

export const DELIVERY_EXPIRY_MS = 24 * 60 * 60_000
/** How long after its expiry an event an older build gave up on still gets its one retry. */
const RECOVERY_WINDOW_MS = 24 * 60 * 60_000
/** An event still undelivered this long after it fired tells the person, once. */
export const RESEARCH_WATCH_OVERDUE_NOTICE_MS = 30 * 60_000
const DETAIL_MAX = 400

export function researchWatchEventFiredMs(event: ResearchWatchEvent): number {
  return Date.parse(event.firedAt)
}
const firedMs = researchWatchEventFiredMs

/**
 * Every attempt by this build records its operation id, so an event without one was tried only
 * under the ids every chat refused (or never tried) and is owed one try after its day ran out.
 */
export function owedOneRetry(event: ResearchWatchEvent, nowMs: number): boolean {
  const { state, operationId } = event.delivery
  if (operationId || (state !== 'pending' && state !== 'expired')) {
    return false
  }
  const expiresAt = firedMs(event) + DELIVERY_EXPIRY_MS
  return expiresAt < nowMs && nowMs <= expiresAt + RECOVERY_WINDOW_MS
}

type DeliveryPlan = {
  /** Sent together as one message, in firing order. */
  batch: number[]
  /** In `batch` for their one retry after an update. */
  recovering: ReadonlySet<number>
  expiring: number[]
}

function planDelivery(
  fired: readonly ResearchWatchEvent[],
  nowMs: number,
  canAttempt: boolean
): DeliveryPlan {
  const batch: number[] = []
  const recovering = new Set<number>()
  const expiring: number[] = []
  fired.forEach((event, index) => {
    const pending = event.delivery.state === 'pending'
    if (pending && firedMs(event) + DELIVERY_EXPIRY_MS >= nowMs) {
      if (canAttempt) {
        batch.push(index)
      }
    } else if (canAttempt && owedOneRetry(event, nowMs)) {
      batch.push(index)
      recovering.add(index)
    } else if (pending) {
      expiring.push(index)
    }
  })
  return { batch, recovering, expiring }
}

function clip(text: string): string {
  return text.slice(0, DETAIL_MAX)
}

export function attempted(
  event: ResearchWatchEvent,
  outcome: ResearchWatchDeliveryResult,
  attempt: { operationId: string; at: string; recovering: boolean }
): ResearchWatchEvent {
  const tried = {
    ...event.delivery,
    attempts: event.delivery.attempts + 1,
    lastAttemptAt: attempt.at,
    operationId: attempt.operationId,
    waitingFor: outcome.state === 'retry' ? (outcome.waitingFor ?? null) : null
  }
  switch (outcome.state) {
    case 'delivered':
      return {
        ...event,
        delivery: { ...tried, state: 'delivered', deliveredAt: attempt.at, detail: outcome.detail }
      }
    case 'failed':
      return { ...event, delivery: { ...tried, state: 'failed', detail: clip(outcome.detail) } }
    case 'parked':
      return {
        ...event,
        delivery: {
          ...tried,
          state: 'parked',
          detail: clip(outcome.detail),
          parked: { reason: outcome.reason, at: attempt.at, notifiedAt: null }
        }
      }
    case 'retry':
      return {
        ...event,
        delivery: attempt.recovering
          ? {
              ...tried,
              state: 'expired',
              detail: clip(`retried once after an Aster update, not delivered: ${outcome.detail}`)
            }
          : { ...tried, state: 'pending', detail: clip(outcome.detail) }
      }
  }
}

export function expired(event: ResearchWatchEvent): ResearchWatchEvent {
  const last = event.delivery.detail ? ` (last try: ${event.delivery.detail})` : ''
  return {
    ...event,
    delivery: {
      ...event.delivery,
      state: 'expired',
      detail: clip(`not delivered within a day${last}`)
    }
  }
}

/** A message the old build never got through says how late it is. */
export function deliveryText(
  watch: ResearchWatch,
  events: readonly ResearchWatchEvent[],
  late: boolean
): string {
  const text = formatResearchWatchDelivery(watch, events)
  return late
    ? `${text}\n(Late: this fired at ${events[0].firedAt}; an Aster update let it through only now.)`
    : text
}

export async function notifyFirings(
  runtime: ResearchWatchRuntime | null,
  watch: ResearchWatch,
  at: string
): Promise<ResearchWatchEvent[]> {
  if (!runtime) {
    return watch.fired
  }
  return Promise.all(
    watch.fired.map(async (event) => {
      if (event.notifiedAt) {
        return event
      }
      await notifyResearchWatchEvent(
        runtime,
        researchWatchTitle(watch, event),
        event.evidence,
        researchWatchNoticeTag(watch, 'watch')
      )
      return { ...event, notifiedAt: at }
    })
  )
}

async function notifyProblem(
  runtime: ResearchWatchRuntime,
  watch: ResearchWatch,
  title: string,
  events: readonly ResearchWatchEvent[]
): Promise<void> {
  const [first] = events
  if (!first) {
    return
  }
  const more = events.length > 1 ? ` (+${events.length - 1} more)` : ''
  const why = first.delivery.detail ? `: ${first.delivery.detail}` : ''
  await notifyResearchWatchEvent(
    runtime,
    title,
    `${researchWatchTitle(watch, first)}${more}${why}`,
    researchWatchNoticeTag(watch, 'watch-failure')
  )
}

/**
 * One notification per kind of trouble per watch: a wake-up that failed, one given up after a
 * day, and one still waiting after half an hour. A recovered event's result shows only in the
 * watch list, so an update does not burst a notification per old event.
 */
export async function notifyDeliveryProblems(
  runtime: ResearchWatchRuntime,
  watch: ResearchWatch,
  before: readonly ResearchWatchEvent[],
  recovering: ReadonlySet<number>,
  now: { at: string; ms: number }
): Promise<ResearchWatchEvent[]> {
  // Why not a parked event's end: the person heard of it when it parked, and it is still listed.
  const changed = (index: number, state: string): boolean =>
    !recovering.has(index) &&
    before[index].delivery.state !== state &&
    before[index].delivery.state !== 'parked' &&
    watch.fired[index].delivery.state === state
  const failed = watch.fired.filter((_, index) => changed(index, 'failed'))
  const gaveUp = watch.fired.filter((_, index) => changed(index, 'expired'))
  const overdue = new Set(
    watch.fired.flatMap((event, index) =>
      event.delivery.state === 'pending' &&
      !event.delivery.overdueNotifiedAt &&
      // Batching and the hourly limit are waits on purpose, not trouble.
      event.delivery.waitingFor !== 'window' &&
      event.delivery.waitingFor !== 'rate' &&
      now.ms - firedMs(event) >= RESEARCH_WATCH_OVERDUE_NOTICE_MS
        ? [index]
        : []
    )
  )
  await notifyProblem(runtime, watch, 'Watch wake-up failed', failed)
  await notifyProblem(runtime, watch, 'Watch wake-up not delivered', gaveUp)
  await notifyProblem(
    runtime,
    watch,
    'Watch wake-up still waiting',
    watch.fired.filter((_, index) => overdue.has(index))
  )
  return watch.fired.map((event, index) =>
    overdue.has(index)
      ? { ...event, delivery: { ...event.delivery, overdueNotifiedAt: now.at } }
      : event
  )
}

export async function deliverResearchWatchEvents<W extends ResearchWatch>(
  runtime: ResearchWatchRuntime | null,
  watch: W,
  now: Date,
  options: { delivery?: ResearchWatchChatDelivery } = {}
): Promise<W> {
  const at = now.toISOString()
  const nowMs = now.getTime()
  const fired = await notifyFirings(runtime, watch, at)
  if (!watch.owner) {
    return { ...watch, fired }
  }
  const plan = planDelivery(fired, nowMs, runtime !== null)
  let attempt: { outcome: ResearchWatchDeliveryResult; operationId: string } | null = null
  if (runtime && plan.batch.length) {
    const events = plan.batch.map((index) => fired[index])
    // Stable across retries of one batch; a recovered batch has its one try under a fresh stamp.
    const stamp = plan.recovering.size ? nowMs : Math.max(...events.map(firedMs))
    const operationId = researchWatchOperationId(watch.id, plan.batch, stamp)
    const text = withResearchWatchHandover(deliveryText(watch, events, plan.recovering.size > 0), [
      watch
    ])
    attempt = {
      operationId,
      outcome: await deliverResearchWatchMessage(
        runtime,
        watch.owner,
        operationId,
        text,
        options.delivery
      )
    }
  }
  const next = {
    ...watch,
    ...(attempt?.outcome.state === 'delivered' && watch.handover ? { handover: null } : {}),
    fired: fired.map((event, index) => {
      if (plan.expiring.includes(index)) {
        return expired(event)
      }
      if (!attempt || !plan.batch.includes(index)) {
        return event
      }
      return attempted(event, attempt.outcome, {
        operationId: attempt.operationId,
        at,
        recovering: plan.recovering.has(index)
      })
    })
  }
  if (!runtime) {
    return next
  }
  return {
    ...next,
    fired: await notifyDeliveryProblems(runtime, next, fired, plan.recovering, { at, ms: nowMs })
  }
}

export function researchWatchNeedsDelivery(watch: ResearchWatch, now: Date = new Date()): boolean {
  const nowMs = now.getTime()
  return watch.fired.some(
    (event) =>
      !event.notifiedAt ||
      event.delivery.state === 'pending' ||
      researchWatchParkedNeedsPass(event, nowMs) ||
      (watch.owner !== null && owedOneRetry(event, nowMs))
  )
}
