import { afterEach, describe, expect, it } from 'vitest'
import type { ResearchRunEndEvent } from '../../../shared/research/research-inbox'
import type { ResearchRunExecutionState } from '../../../shared/research/research-run-manifest'
import { onResearchRunEnd, resetResearchRunEndEventsForTests } from './research-run-end-events'
import { createResearchRunEndPoll, type PolledRun } from './research-run-end-poll'

afterEach(resetResearchRunEndEventsForTests)

function rig(initial: Record<string, ResearchRunExecutionState>) {
  const runs = new Map(Object.entries(initial))
  const worktrees = ['wt-1']
  const poll = createResearchRunEndPoll({
    listWorktreeIds: () => worktrees,
    readRuns: async () => ({
      project: '/proj',
      runs: [...runs].map(([name, state]): PolledRun => ({
        experiment: 'lora',
        run: name,
        state,
        finishedAt: state === 'running' ? null : '2026-12-15T04:00:00.000Z'
      }))
    }),
    now: () => new Date('2026-12-15T04:01:00.000Z')
  })
  const events: ResearchRunEndEvent[] = []
  onResearchRunEnd((event) => events.push(event))
  return { runs, poll, events, worktrees }
}

describe('the manifest source of Run-end events', () => {
  it('announces a Run it saw running once it reports an end, and only once', async () => {
    const { runs, poll, events } = rig({ 'run-1': 'running' })
    await poll.poll()
    runs.set('run-1', 'failed')
    await poll.poll()
    await poll.poll()

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      project: '/proj',
      worktreeId: 'wt-1',
      experiment: 'lora',
      run: 'lora/run-1',
      state: 'failed',
      source: 'manifest',
      endedAt: '2026-12-15T04:00:00.000Z'
    })
  })

  it('seeds on the first read: a Run that already ended while the host was away is not announced', async () => {
    const { poll, events } = rig({ 'run-1': 'succeeded', 'run-2': 'running' })
    await poll.poll()
    await poll.poll()
    expect(events).toEqual([])
  })

  it('does not announce a Run that was never seen running, or one that only changed to unknown', async () => {
    const { runs, poll, events } = rig({ 'run-1': 'unknown' })
    await poll.poll()
    runs.set('run-1', 'succeeded')
    runs.set('run-2', 'succeeded')
    await poll.poll()
    expect(events).toEqual([])
  })

  it('announces each of several Runs that end together', async () => {
    const { runs, poll, events } = rig({ 'run-1': 'running', 'run-2': 'running' })
    await poll.poll()
    runs.set('run-1', 'succeeded')
    runs.set('run-2', 'cancelled')
    await poll.poll()
    expect(events.map((event) => [event.run, event.state])).toEqual([
      ['lora/run-1', 'succeeded'],
      ['lora/run-2', 'cancelled']
    ])
  })

  it('skips a workspace that cannot be read, and forgets one that was removed', async () => {
    const { runs, poll, events, worktrees } = rig({ 'run-1': 'running' })
    await poll.poll()
    worktrees.splice(0)
    await poll.poll()
    worktrees.push('wt-1')
    // Forgotten: the next read only seeds, so the end is not announced.
    runs.set('run-1', 'failed')
    await poll.poll()
    expect(events).toEqual([])
  })
})
