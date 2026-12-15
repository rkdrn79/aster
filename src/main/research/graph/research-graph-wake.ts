import type { GraphRecord } from '../../../research-harness/research-graph-schema.mjs'
import { graphView } from '../../../research-harness/research-graph-state.mjs'
import type { ResearchGraphSchedule } from '../../../shared/research/research-graph-schedule'
import type { ResearchWatchOwner } from '../../../shared/research/research-run-watch'
import {
  RESEARCH_WATCH_BATCH_LIMITS,
  type ResearchWatchWakeMode
} from '../../../shared/research/research-watch-wake-mode'
import { researchWatchOwnerKey } from '../research-watch-batch-pass'
import type { ResearchWatchDeliveryResult } from '../research-run-watch-delivery'
import { researchWatchGroupOperationId } from '../research-watch-chat-delivery'

// A graph wakes its chat through W's batched wake path: one message per chat per pass at most,
// never one per node. Failures, stuck nodes and a finished graph go out at the end of the pass;
// a node that merely passed waits for the batch window, because the host already started what
// comes after it and the agent has nothing to do.

export { graphEvents, queueGraphEvents } from './research-graph-events'

const HOUR_MS = 60 * 60_000
const DELIVERY_EXPIRY_MS = 24 * HOUR_MS

/** One message for one chat: each graph's state line and its events since the last wake-up. */
export function composeGraphWake(
  entries: readonly { schedule: ResearchGraphSchedule; record: GraphRecord | null }[],
  now: Date
): string {
  const count = entries.reduce((sum, entry) => sum + entry.schedule.pending.length, 0)
  const lines = [`[Aster research graph] ${count} update${count === 1 ? '' : 's'}:`]
  for (const { schedule, record } of entries) {
    if (!schedule.pending.length) {
      continue
    }
    if (record) {
      const view = graphView(record, now)
      const { counts } = view
      lines.push(
        '',
        `Graph ${view.id} "${view.name}": ${view.state} · ${counts.done}/${counts.total} done` +
          `${counts.running ? ` · ${counts.running} running` : ''}${counts.waitingPerson ? ` · ${counts.waitingPerson} on the person` : ''}`
      )
    } else {
      lines.push('', `Graph ${schedule.graphId}:`)
    }
    lines.push(...schedule.pending.map((item) => `- ${item.text}`))
  }
  lines.push(
    '',
    'Aster keeps running the graph: nodes that are ready start on their own. Act only on failures, ' +
      'stuck nodes or the finished graph; otherwise end your turn.'
  )
  return lines.join('\n')
}

export type GraphWakeDeps = {
  mode: ResearchWatchWakeMode
  deliver: (
    owner: ResearchWatchOwner,
    operationId: string,
    text: string
  ) => Promise<ResearchWatchDeliveryResult>
  /** `project`: the graph's project when the notice is about one project, for phone push. */
  notify: (title: string, body: string, project: string | null) => Promise<void>
}

function cleared(schedule: ResearchGraphSchedule): ResearchGraphSchedule {
  return { ...schedule, pending: [], delivery: null }
}

/**
 * Sends each chat's due wake-up and returns the schedules as they stand after. A chat is due when
 * an event needs attention, when its oldest event is past the batch window and the per-hour limit
 * allows, or every pass in `immediate` mode.
 */
export async function flushGraphWakes(
  schedules: readonly ResearchGraphSchedule[],
  records: ReadonlyMap<ResearchGraphSchedule, GraphRecord | null>,
  now: Date,
  deps: GraphWakeDeps
): Promise<ResearchGraphSchedule[]> {
  const result = new Map(schedules.map((schedule) => [schedule, schedule]))
  const groups = new Map<string, ResearchGraphSchedule[]>()
  for (const schedule of schedules) {
    if (!schedule.pending.length) {
      continue
    }
    const key =
      schedule.owner && deps.mode !== 'notify' ? researchWatchOwnerKey(schedule.owner) : ''
    groups.set(key, [...(groups.get(key) ?? []), schedule])
  }
  for (const [key, group] of groups) {
    const pending = group.flatMap((schedule) => schedule.pending)
    const projects = new Set(group.map((schedule) => schedule.project))
    const project = projects.size === 1 ? (group[0]?.project ?? null) : null
    if (!key) {
      // No chat to wake (or the person chose notifications): tell the person what needs them.
      const attention = pending.filter((item) => item.attention)
      if (attention.length) {
        await deps.notify(
          'Research graph',
          attention
            .map((item) => item.text)
            .join('\n')
            .slice(0, 900),
          project
        )
      }
      group.forEach((schedule) => result.set(schedule, cleared(schedule)))
      continue
    }
    const oldestMs = Math.min(...pending.map((item) => Date.parse(item.at)))
    const recentWakes = group
      .flatMap((schedule) => schedule.wakes)
      .filter((at) => now.getTime() - Date.parse(at) < HOUR_MS)
    const due =
      deps.mode === 'immediate' ||
      pending.some((item) => item.attention) ||
      (now.getTime() - oldestMs >= RESEARCH_WATCH_BATCH_LIMITS.windowMs &&
        new Set(recentWakes).size < RESEARCH_WATCH_BATCH_LIMITS.maxWakeUpsPerHour)
    if (!due) {
      continue
    }
    const stampMs = Math.min(
      oldestMs,
      ...group.map((schedule) => schedule.delivery?.stampMs ?? oldestMs)
    )
    const operationId = researchWatchGroupOperationId(
      `graph:${key}`,
      group.flatMap((schedule) =>
        schedule.pending.map((item) => `${schedule.project}:${schedule.graphId}:${item.id}`)
      ),
      stampMs
    )
    const text = composeGraphWake(
      group.map((schedule) => ({ schedule, record: records.get(schedule) ?? null })),
      now
    )
    const delivered = await deps.deliver(group[0].owner!, operationId, text)
    for (const schedule of group) {
      if (delivered.state === 'delivered') {
        result.set(schedule, {
          ...cleared(schedule),
          wakes: [
            ...schedule.wakes.filter((at) => now.getTime() - Date.parse(at) < HOUR_MS),
            now.toISOString()
          ].slice(-50)
        })
      } else if (delivered.state === 'failed' || now.getTime() - oldestMs > DELIVERY_EXPIRY_MS) {
        result.set(schedule, cleared(schedule))
      } else {
        result.set(schedule, {
          ...schedule,
          delivery: {
            attempts: (schedule.delivery?.attempts ?? 0) + 1,
            lastAttemptAt: now.toISOString(),
            detail: delivered.detail.slice(0, 400),
            stampMs
          }
        })
      }
    }
    if (
      delivered.state === 'failed' ||
      (delivered.state === 'retry' && now.getTime() - oldestMs > DELIVERY_EXPIRY_MS)
    ) {
      await deps.notify(
        'Research graph update not delivered',
        `${delivered.detail}. ${pending
          .filter((item) => item.attention)
          .map((item) => item.text)
          .join(' ')}`.slice(0, 900),
        project
      )
    }
  }
  return schedules.map((schedule) => result.get(schedule) ?? schedule)
}
