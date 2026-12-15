import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  researchRunEndKey,
  type ResearchRunEndEvent
} from '../../../shared/research/research-inbox'
import {
  onResearchRunEnd,
  publishResearchRunEnd,
  RESEARCH_RUN_END_DEDUPE_MS,
  resetResearchRunEndEventsForTests,
  setResearchRunEndWorktreeResolver,
  type ResearchRunEndInput
} from './research-run-end-events'

const ended = (overrides: Partial<ResearchRunEndInput> = {}): ResearchRunEndInput => ({
  project: '/home/me/proj',
  experiment: 'lora',
  run: 'lora/run-1',
  state: 'failed',
  jobState: 'timeout',
  reason: 'SLURM job 12 timeout.',
  source: 'slurm',
  endedAt: '2026-12-15T03:00:00.000Z',
  ...overrides
})

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  resetResearchRunEndEventsForTests()
  vi.restoreAllMocks()
})

describe('onResearchRunEnd', () => {
  it('delivers a Run end to every subscriber, with the contract version and workspace', async () => {
    setResearchRunEndWorktreeResolver(async (project) => `repo::${project}`)
    const first: ResearchRunEndEvent[] = []
    const second: ResearchRunEndEvent[] = []
    onResearchRunEnd((event) => first.push(event))
    onResearchRunEnd((event) => second.push(event))

    expect(await publishResearchRunEnd(ended())).toBe(true)

    expect(first).toEqual([
      { ...ended(), v: 1, worktreeId: 'repo::/home/me/proj' } satisfies ResearchRunEndEvent
    ])
    expect(second).toEqual(first)
  })

  it('keeps the workspace an emitter already knew, and tolerates a resolver that fails', async () => {
    setResearchRunEndWorktreeResolver(async () => {
      throw new Error('no workspace')
    })
    const seen: ResearchRunEndEvent[] = []
    onResearchRunEnd((event) => seen.push(event))
    await publishResearchRunEnd(ended({ worktreeId: 'wt-1' }), 1_000)
    await publishResearchRunEnd(ended({ run: 'lora/run-2' }), 1_000)
    expect(seen.map((event) => event.worktreeId)).toEqual(['wt-1', null])
  })

  it('drops the same Run end that a second emitter saw within the window', async () => {
    const seen: ResearchRunEndEvent[] = []
    onResearchRunEnd((event) => seen.push(event))
    const t0 = 1_000_000

    expect(await publishResearchRunEnd(ended({ source: 'slurm' }), t0)).toBe(true)
    expect(await publishResearchRunEnd(ended({ source: 'manifest' }), t0 + 60_000)).toBe(false)
    expect(seen.map((event) => event.source)).toEqual(['slurm'])
    expect(researchRunEndKey(seen[0]!)).toBe('/home/me/proj\0lora/run-1')
  })

  it('announces a Run that ends again after the window (a resumed Run)', async () => {
    const seen: ResearchRunEndEvent[] = []
    onResearchRunEnd((event) => seen.push(event))
    const t0 = 5_000_000
    await publishResearchRunEnd(ended(), t0)
    await publishResearchRunEnd(ended(), t0 + RESEARCH_RUN_END_DEDUPE_MS + 1)
    expect(seen).toHaveLength(2)
  })

  it('treats two projects with one Run name as two Runs', async () => {
    const seen: ResearchRunEndEvent[] = []
    onResearchRunEnd((event) => seen.push(event))
    await publishResearchRunEnd(ended({ project: '/a' }), 1)
    await publishResearchRunEnd(ended({ project: '/b' }), 1)
    expect(seen).toHaveLength(2)
  })

  it('lets two emitters racing on one end get one event', async () => {
    setResearchRunEndWorktreeResolver(
      () => new Promise((resolve) => setTimeout(() => resolve('wt'), 5))
    )
    const seen: ResearchRunEndEvent[] = []
    onResearchRunEnd((event) => seen.push(event))
    const results = await Promise.all([
      publishResearchRunEnd(ended({ source: 'manifest' }), 10),
      publishResearchRunEnd(ended({ source: 'slurm' }), 11)
    ])
    expect(results.toSorted()).toEqual([false, true])
    expect(seen).toHaveLength(1)
  })

  it('never lets one failing subscriber stop the others, and stops after unsubscribing', async () => {
    const seen: string[] = []
    onResearchRunEnd(() => {
      throw new Error('boom')
    })
    const off = onResearchRunEnd((event) => seen.push(event.run))
    await publishResearchRunEnd(ended({ run: 'lora/run-1' }), 1)
    off()
    await publishResearchRunEnd(ended({ run: 'lora/run-2' }), 1)
    expect(seen).toEqual(['lora/run-1'])
  })
})
