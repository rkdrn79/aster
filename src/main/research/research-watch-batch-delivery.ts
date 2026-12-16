/**
 * What a pass does with the events of every watch at once, so one agent chat is woken once for
 * all of them instead of once per watch.
 *
 * - `batch` (default): events for one chat that fire within a window become ONE wake-up, and an
 *   event that arrives while one is still waiting (the window, the hourly limit, a busy chat)
 *   joins it. At most a few wake-ups per chat per hour; the rest ride in the next one. A busy
 *   chat is steered into where its agent takes that, else waited on. What fired while Aster was
 *   not running is held for the person.
 * - `immediate`: a wake-up per watch as it fires (a busy chat is steered or queued), as before.
 * - `notify`: nothing wakes an agent; the person is notified.
 * - A sweep (`--job a,b,c --on all-exit`) wakes once when its condition holds, in every mode but
 *   `notify`, and is not counted against the hourly limit: it is the one wake-up its agent asked for.
 */

import type { ResearchWatch, ResearchWatchEvent } from '../../shared/research/research-run-watch'
import { researchWatchGroupOperationId } from './research-watch-chat-delivery'
import {
  deliverResearchWatchMessage,
  formatResearchWatchDelivery,
  type ResearchWatchRuntime
} from './research-run-watch-delivery'
import {
  attempted,
  DELIVERY_EXPIRY_MS,
  deliverResearchWatchEvents,
  expired,
  researchWatchEventFiredMs
} from './research-watch-event-delivery'
import {
  BatchPass,
  isPersonReleasedEvent,
  notifyNewEvents,
  ownerGroup,
  withDelivery,
  WAIT_DETAIL,
  HOUR_MS,
  researchWatchOwnerKey,
  type OwnerGroup,
  type ResearchWatchBatchOptions,
  type ResearchWatchBatchResult
} from './research-watch-batch-pass'
import {
  closeSweep,
  memberIds,
  sentByPerson,
  settleSweepsForNotify,
  startSweeps,
  sweepGroups
} from './research-watch-batch-sweeps'
import { formatResearchSweepDelivery } from './research-watch-sweep-delivery'
import { withResearchWatchHandover } from './research-watch-handover'
import {
  clearResearchWatchHandovers,
  expireParkedResearchWatchEvents,
  notifyParkedResearchWatchEvents
} from './research-watch-parked-pass'

export { triggeredResearchSweepWatchIds } from './research-watch-batch-sweeps'
export {
  releaseHeldResearchWatchEvents,
  type ResearchWatchWakeSelector
} from './research-watch-wake'
export type {
  ResearchWatchBatchOptions,
  ResearchWatchBatchResult
} from './research-watch-batch-pass'

function skipPendingForNotify(pass: BatchPass): void {
  for (const watch of pass.byId.values()) {
    if (watch.owner && !watch.sweep) {
      pass.patchWhere(
        watch.id,
        (event) => event.delivery.state === 'pending' && !isPersonReleasedEvent(event),
        (event) =>
          withDelivery(event, {
            state: 'skipped',
            detail: 'wake-ups are off (When jobs end: only notify me)',
            waitingFor: null
          })
      )
    }
  }
}

function eventsOf(pass: BatchPass, group: OwnerGroup): ResearchWatchEvent[] {
  return [
    ...group.refs.map((ref) => pass.event(ref)),
    ...group.sweeps.flatMap((sweep) =>
      sweep.members.flatMap((member) =>
        pass.byId.get(member.id)!.fired.filter((event) => event.delivery.state === 'pending')
      )
    )
  ]
}

function wakeUpsInLastHour(pass: BatchPass, ownerKey: string): number {
  const sent = new Set<string>()
  for (const watch of pass.byId.values()) {
    if (!watch.owner || researchWatchOwnerKey(watch.owner) !== ownerKey) {
      continue
    }
    for (const event of watch.fired) {
      const at = event.delivery.deliveredAt
      if (
        event.delivery.state === 'delivered' &&
        at &&
        pass.nowMs - Date.parse(at) < HOUR_MS &&
        pass.nowMs >= Date.parse(at)
      ) {
        sent.add(event.delivery.operationId ?? at)
      }
    }
  }
  return sent.size
}

function otherWatchesStillWaiting(pass: BatchPass, ownerKey: string): boolean {
  return [...pass.byId.values()].some(
    (watch) =>
      watch.state === 'active' && watch.owner && researchWatchOwnerKey(watch.owner) === ownerKey
  )
}

function markWaiting(pass: BatchPass, group: OwnerGroup, reason: 'window' | 'rate'): void {
  const change = (event: ResearchWatchEvent): ResearchWatchEvent =>
    event.delivery.waitingFor === reason && event.delivery.detail === WAIT_DETAIL[reason]
      ? event
      : withDelivery(event, { waitingFor: reason, detail: WAIT_DETAIL[reason] })
  for (const watchId of new Set(group.refs.map((ref) => ref.watchId))) {
    pass.patchWhere(watchId, (event) => event.delivery.state === 'pending', change)
  }
}

function groupWatchIds(group: OwnerGroup): Set<string> {
  return new Set([...group.refs.map((ref) => ref.watchId), ...group.sweeps.flatMap(memberIds)])
}

/** One message for everything the chat is owed: a single watch reads as it always did. */
function groupText(pass: BatchPass, group: OwnerGroup): string {
  const sections: { firedMs: number; text: string }[] = []
  const byWatch = new Map<string, number[]>()
  for (const ref of group.refs) {
    byWatch.set(ref.watchId, [...(byWatch.get(ref.watchId) ?? []), ref.index])
  }
  for (const [watchId, indices] of byWatch) {
    const watch = pass.byId.get(watchId)!
    const events = indices.map((index) => watch.fired[index])
    sections.push({
      firedMs: Math.min(...events.map(researchWatchEventFiredMs)),
      text: formatResearchWatchDelivery(watch, events)
    })
  }
  for (const sweep of group.sweeps) {
    const members = sweep.members.map((member) => pass.byId.get(member.id)!)
    const events = members.flatMap((member) => member.fired)
    sections.push({
      firedMs: Math.min(...events.map(researchWatchEventFiredMs)),
      text: formatResearchSweepDelivery(members, sweep.sweep, sweep.because, sweep.evaluation)
    })
  }
  sections.sort((a, b) => a.firedMs - b.firedMs)
  const text =
    sections.length === 1
      ? sections[0].text
      : [`[Aster research watch] ${sections.length} updates:`, ...sections.map((s) => s.text)].join(
          '\n\n'
        )
  return withResearchWatchHandover(
    text,
    [...groupWatchIds(group)].map((id) => pass.byId.get(id)!)
  )
}

function operationParts(group: OwnerGroup, pass: BatchPass): string[] {
  const parts = group.refs.map((ref) => `${ref.watchId}:${ref.index}`)
  for (const sweep of group.sweeps) {
    for (const member of sweep.members) {
      pass.byId.get(member.id)!.fired.forEach((event, index) => {
        if (event.delivery.state === 'pending') {
          parts.push(`${member.id}:${index}`)
        }
      })
    }
  }
  return parts
}

async function flushGroup(pass: BatchPass, group: OwnerGroup): Promise<void> {
  const events = eventsOf(pass, group)
  const stamp = Math.max(...events.map(researchWatchEventFiredMs))
  const operationId = researchWatchGroupOperationId(group.key, operationParts(group, pass), stamp)
  const text = groupText(pass, group)
  const outcome = await deliverResearchWatchMessage(
    pass.runtime!,
    group.owner,
    operationId,
    text,
    'steer-or-hold'
  )
  const tried = (event: ResearchWatchEvent): ResearchWatchEvent =>
    event.delivery.state === 'pending'
      ? attempted(event, outcome, { operationId, at: pass.at, recovering: false })
      : event
  for (const watchId of new Set(group.refs.map((ref) => ref.watchId))) {
    pass.patchWhere(watchId, (event) => event.delivery.state === 'pending', tried)
  }
  for (const sweep of group.sweeps) {
    for (const id of memberIds(sweep)) {
      pass.patchWhere(id, (event) => event.delivery.state === 'pending', tried)
    }
    if (outcome.state !== 'retry') {
      closeSweep(pass, sweep)
    }
  }
  if (outcome.state === 'delivered') {
    clearResearchWatchHandovers(pass, groupWatchIds(group))
  }
}

/**
 * "Only notify me" wakes no agent on its own, but a closed chat's Reopen or Takeover is the
 * person's instruction: what it released goes out as one wake-up per chat all the same.
 */
async function sendWhatThePersonReleased(pass: BatchPass): Promise<void> {
  if (!pass.runtime) {
    return
  }
  const groups = new Map<string, OwnerGroup>()
  for (const sweepGroup of sweepGroups(pass).filter(sentByPerson)) {
    const owner = sweepGroup.members.find((member) => member.owner)?.owner ?? null
    ownerGroup(groups, owner)?.sweeps.push(sweepGroup)
  }
  for (const watch of pass.byId.values()) {
    if (watch.owner && !watch.sweep && watch.fired.some(isPersonReleasedEvent)) {
      watch.fired.forEach((event, index) => {
        if (event.delivery.state === 'pending') {
          ownerGroup(groups, watch.owner)?.refs.push({ watchId: watch.id, index })
        }
      })
    }
  }
  for (const group of groups.values()) {
    await flushGroup(pass, group)
  }
}

function expireOld(pass: BatchPass, watch: ResearchWatch): void {
  pass.patchWhere(
    watch.id,
    (event) =>
      event.delivery.state === 'pending' &&
      researchWatchEventFiredMs(event) + DELIVERY_EXPIRY_MS < pass.nowMs,
    expired
  )
}

/**
 * One pass over every watch's events: notifications, then wake-ups by the mode. Returns every
 * watch, changed or not; the caller saves what differs.
 */
export async function deliverResearchWatches(
  runtime: ResearchWatchRuntime | null,
  watches: readonly ResearchWatch[],
  now: Date,
  options: ResearchWatchBatchOptions
): Promise<ResearchWatchBatchResult> {
  const pass = new BatchPass(runtime, watches, now, options)
  await notifyNewEvents(pass)
  expireParkedResearchWatchEvents(pass)
  if (options.mode === 'notify') {
    await sendWhatThePersonReleased(pass)
    skipPendingForNotify(pass)
    await settleSweepsForNotify(pass)
    await notifyParkedResearchWatchEvents(pass)
    return { watches: [...pass.byId.values()], cancelledIds: pass.cancelledIds }
  }
  const groups = new Map<string, OwnerGroup>()
  await startSweeps(pass, groups)
  for (const watch of pass.byId.values()) {
    if (!watch.owner || watch.sweep) {
      continue
    }
    if (options.mode === 'immediate') {
      const delivered = await deliverResearchWatchEvents(runtime, watch, now, {
        delivery: 'steer-or-queue'
      })
      pass.settle(delivered)
      continue
    }
    expireOld(pass, watch)
    const current = pass.byId.get(watch.id)!
    current.fired.forEach((event, index) => {
      if (event.delivery.state === 'pending') {
        ownerGroup(groups, watch.owner)?.refs.push({ watchId: watch.id, index })
      }
    })
  }
  for (const group of groups.values()) {
    if (!runtime) {
      continue
    }
    const events = eventsOf(pass, group)
    if (!events.length) {
      continue
    }
    const released = events.some((event) => event.delivery.released)
    const oldest = Math.min(...events.map(researchWatchEventFiredMs))
    const ready =
      pass.nowMs - oldest >= pass.limits.windowMs || !otherWatchesStillWaiting(pass, group.key)
    const limited = wakeUpsInLastHour(pass, group.key) >= pass.limits.maxWakeUpsPerHour
    if (released || group.sweeps.length > 0 || (ready && !limited)) {
      await flushGroup(pass, group)
    } else {
      markWaiting(pass, group, ready ? 'rate' : 'window')
    }
  }
  await pass.reportProblems()
  await notifyParkedResearchWatchEvents(pass)
  return { watches: [...pass.byId.values()], cancelledIds: pass.cancelledIds }
}
