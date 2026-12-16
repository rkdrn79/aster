/**
 * The parked steps of a batch pass: a parked wake-up becomes history after its long life, the
 * person hears once per closed chat and pass (not once per job), and the chat that took over gets
 * the handover line first in its next wake-up.
 */

import type { ResearchWatch, ResearchWatchEvent } from '../../shared/research/research-run-watch'
import {
  isParkedResearchWatchEvent,
  researchWatchParkedLifeOver
} from '../../shared/research/research-watch-parked'
import { notifyResearchWatchEvent } from './research-run-watch-delivery'
import { HOUR_MS, withDelivery, type BatchPass } from './research-watch-batch-pass'
import { researchWatchOwnerChatName } from './research-watch-owner-chat'

const PARKED_LIFE_DAYS = 7

// Why `parked` stays: it marks history the person already heard of, so no list or card turns it
// into a "could not wake" notice per job a week later.
function parkedExpired(event: ResearchWatchEvent): ResearchWatchEvent {
  return withDelivery(event, {
    state: 'expired',
    detail: `the owner chat stayed closed for ${PARKED_LIFE_DAYS} days; it was never woken`
  })
}

/** Parked wake-ups past their long life leave the person's list for the watch history. */
export function expireParkedResearchWatchEvents(pass: BatchPass): void {
  for (const watch of pass.byId.values()) {
    if (watch.fired.some((event) => researchWatchParkedLifeOver(event, pass.nowMs))) {
      pass.patchWhere(
        watch.id,
        (event) => researchWatchParkedLifeOver(event, pass.nowMs),
        parkedExpired
      )
    }
  }
}

type OwnerParked = { sessionId: string; watches: ResearchWatch[]; untold: number }

function parkedByOwner(pass: BatchPass): Map<string, OwnerParked> {
  const owners = new Map<string, OwnerParked>()
  for (const watch of pass.byId.values()) {
    const sessionId = watch.owner?.agentSessionId
    const parked = watch.fired.filter(isParkedResearchWatchEvent)
    if (!sessionId || !parked.length) {
      continue
    }
    const entry = owners.get(sessionId) ?? { sessionId, watches: [], untold: 0 }
    entry.watches.push(watch)
    entry.untold += parked.filter((event) => !event.delivery.parked?.notifiedAt).length
    owners.set(sessionId, entry)
  }
  return owners
}

function toldWithinHour(entry: OwnerParked, nowMs: number): boolean {
  return entry.watches.some((watch) =>
    watch.fired.some((event) => {
      const at = event.delivery.parked?.notifiedAt
      return at !== null && at !== undefined && nowMs - Date.parse(at) < HOUR_MS
    })
  )
}

function noticeBody(entry: OwnerParked): string {
  const jobs = entry.watches.filter((watch) => watch.kind === 'job').length
  const runs = entry.watches.length - jobs
  const what = [
    jobs ? `${jobs} job${jobs === 1 ? '' : 's'}` : '',
    runs ? `${runs} Run${runs === 1 ? '' : 's'}` : ''
  ]
    .filter(Boolean)
    .join(' and ')
  const name = researchWatchOwnerChatName(entry.sessionId)
  const chat = name ? `the chat “${name}”` : 'its chat'
  return `Results of ${what} could not reach ${chat} because its tab is closed. Reopen it, or let another chat take over.`
}

/**
 * One desktop notice per closed chat and pass in which its wake-ups parked; none again within the
 * hour, since later ones join the same waiting item. Untagged, so phones are not pushed twice:
 * the inbox item (`watch-parked`) reaches them through the push batching.
 */
export async function notifyParkedResearchWatchEvents(pass: BatchPass): Promise<void> {
  // Why no runtime means no mark: a notice nobody could send is still owed.
  if (!pass.runtime) {
    return
  }
  for (const entry of parkedByOwner(pass).values()) {
    if (!entry.untold) {
      continue
    }
    if (!toldWithinHour(entry, pass.nowMs)) {
      await notifyResearchWatchEvent(
        pass.runtime,
        'Results waiting: the chat was closed',
        noticeBody(entry)
      )
    }
    for (const watch of entry.watches) {
      pass.patchWhere(
        watch.id,
        (event) => isParkedResearchWatchEvent(event) && !event.delivery.parked?.notifiedAt,
        (event) =>
          withDelivery(event, {
            parked: {
              reason: event.delivery.parked?.reason ?? 'owner-closed',
              at: event.delivery.parked?.at ?? pass.at,
              notifiedAt: pass.at
            }
          })
      )
    }
  }
}

/** After a wake-up reached its chat, the handover line is not said again. */
export function clearResearchWatchHandovers(pass: BatchPass, watchIds: Iterable<string>): void {
  for (const id of watchIds) {
    const watch = pass.byId.get(id)
    if (watch?.handover) {
      pass.setWatch({ ...watch, handover: null })
    }
  }
}
