/** The sweep step of a batch pass: when a sweep fires, and what becomes of its members. */

import { CLI_NAME } from '../../shared/product-brand'
import type {
  ResearchWatch,
  ResearchWatchEvent,
  ResearchWatchSweep
} from '../../shared/research/research-run-watch'
import { evaluateResearchSweep } from '../../shared/research/research-watch-sweep'
import {
  isPersonReleasedEvent,
  notifySweep,
  ownerGroup,
  withDelivery,
  type BatchPass,
  type OwnerGroup,
  type SweepGroup
} from './research-watch-batch-pass'
import { describeResearchSweepTrigger, researchSweepTitle } from './research-watch-sweep-delivery'

export function sweepGroups(pass: BatchPass): SweepGroup[] {
  const bySweep = new Map<string, { sweep: ResearchWatchSweep; members: ResearchWatch[] }>()
  for (const watch of pass.byId.values()) {
    if (watch.sweep) {
      const entry = bySweep.get(watch.sweep.id) ?? { sweep: watch.sweep, members: [] }
      entry.members.push(watch)
      bySweep.set(watch.sweep.id, entry)
    }
  }
  const groups: SweepGroup[] = []
  for (const { sweep, members } of bySweep.values()) {
    const evaluation = evaluateResearchSweep(members, sweep.until)
    const owes = members.some((member) =>
      member.fired.some((event) => ['in-sweep', 'pending'].includes(event.delivery.state))
    )
    if (evaluation.because && owes) {
      groups.push({ sweep, members, evaluation, because: evaluation.because })
    }
  }
  return groups
}

export function closeSweep(pass: BatchPass, group: SweepGroup): void {
  // Why: a sweep wakes once; members still running are not watched on after it.
  for (const member of group.evaluation.running) {
    const current = pass.byId.get(member.id)
    if (current && current.state === 'active') {
      pass.setWatch({ ...current, state: 'cancelled', endedAt: pass.at })
      pass.cancelledIds.push(member.id)
    }
  }
}

export function memberIds(group: SweepGroup): string[] {
  return group.members.map((member) => member.id)
}

export function setSweepEvents(
  pass: BatchPass,
  group: SweepGroup,
  from: readonly ResearchWatchEvent['delivery']['state'][],
  delivery: Partial<ResearchWatchEvent['delivery']>
): void {
  for (const id of memberIds(group)) {
    pass.patchWhere(
      id,
      (event) => from.includes(event.delivery.state),
      (event) => withDelivery(event, delivery)
    )
  }
}

/** A sweep whose wake-up the person sent on purpose: it goes out even with wake-ups off. */
export function sentByPerson(group: SweepGroup): boolean {
  return group.members.some((member) => member.fired.some(isPersonReleasedEvent))
}

/** `notify` mode: a sweep that fires only notifies, unless the person sent it on purpose. */
export async function settleSweepsForNotify(pass: BatchPass): Promise<void> {
  for (const group of sweepGroups(pass)) {
    if (sentByPerson(group)) {
      continue
    }
    await notifySweep(
      pass,
      researchSweepTitle(group.sweep, group.because, group.evaluation),
      'Only a notification: the agent is not woken (When jobs end).'
    )
    setSweepEvents(pass, group, ['in-sweep', 'pending'], {
      state: 'skipped',
      detail: 'wake-ups are off (When jobs end: only notify me)'
    })
    closeSweep(pass, group)
  }
}

export async function startSweeps(pass: BatchPass, groups: Map<string, OwnerGroup>): Promise<void> {
  for (const sweepGroup of sweepGroups(pass)) {
    const { sweep, evaluation, because } = sweepGroup
    const title = researchSweepTitle(sweep, because, evaluation)
    const fresh = sweepGroup.members.some((member) =>
      member.fired.some((event) => event.delivery.state === 'in-sweep')
    )
    if (fresh && pass.options.catchUp && pass.options.mode === 'batch') {
      await notifySweep(
        pass,
        'Watch events held while Aster was away',
        `${title}. The agent has not been woken: ${CLI_NAME} research watch wake ${sweep.id}`
      )
      setSweepEvents(pass, sweepGroup, ['in-sweep'], {
        state: 'held',
        detail: 'fired while Aster was not running; it waits for you to wake the agent'
      })
      continue
    }
    if (fresh) {
      await notifySweep(pass, title, describeResearchSweepTrigger(because, evaluation, sweep))
    }
    setSweepEvents(pass, sweepGroup, ['in-sweep'], { state: 'pending', detail: null })
    const owner = sweepGroup.members.find((member) => member.owner)?.owner ?? null
    const group = ownerGroup(groups, owner)
    if (group) {
      group.sweeps.push({
        ...sweepGroup,
        members: sweepGroup.members.map((member) => pass.byId.get(member.id)!)
      })
    }
  }
}

/**
 * The watches of every sweep whose condition holds and that still owes its wake-up: the service
 * treats them as due, since no one member's own check says the sweep is over.
 */
export function triggeredResearchSweepWatchIds(watches: readonly ResearchWatch[]): Set<string> {
  const bySweep = new Map<string, ResearchWatch[]>()
  for (const watch of watches) {
    if (watch.sweep) {
      bySweep.set(watch.sweep.id, [...(bySweep.get(watch.sweep.id) ?? []), watch])
    }
  }
  const ids = new Set<string>()
  for (const members of bySweep.values()) {
    const until = members[0].sweep!.until
    const owes = members.some((member) =>
      member.fired.some((event) => ['in-sweep', 'pending'].includes(event.delivery.state))
    )
    if (owes && evaluateResearchSweep(members, until).because) {
      members.forEach((member) => ids.add(member.id))
    }
  }
  return ids
}
