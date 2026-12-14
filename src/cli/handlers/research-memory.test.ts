import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HandlerContext } from '../dispatch'
import type { RuntimeClient } from '../runtime-client'
import { RESEARCH_MEMORY_HANDLERS } from './research-memory'

const harness = vi.hoisted(() => ({ runHarness: vi.fn<(args: string[]) => Promise<number>>() }))
vi.mock('./research-state', async (importOriginal) => ({
  ...(await importOriginal()),
  runHarness: harness.runHarness
}))

// Why: the handlers read only `flags`, `cwd` and `json`; the client is never called.
const client: RuntimeClient = Object.create(null)

function context(flags: Record<string, string | boolean>, json = false): HandlerContext {
  return { flags: new Map(Object.entries(flags)), client, cwd: '/proj', json }
}

beforeEach(() => {
  harness.runHarness.mockReset().mockResolvedValue(0)
})

describe('research memory handlers', () => {
  it('forwards a proposal with `--name=value` so a summary may start with dashes', async () => {
    await RESEARCH_MEMORY_HANDLERS['research memory propose'](
      context(
        {
          type: 'lesson',
          summary: '--fp16 overflowed at lr 1e-3',
          tag: 'fp16\u0000lora',
          scope: 'experiment:lora-rank'
        },
        true
      )
    )
    expect(harness.runHarness).toHaveBeenCalledWith(
      [
        'memory',
        'propose',
        '--type=lesson',
        '--summary=--fp16 overflowed at lr 1e-3',
        '--scope=experiment:lora-rank',
        '--tag=fp16',
        '--tag=lora',
        '--json'
      ],
      '/proj',
      null
    )
  })

  it('passes the person’s words and the closed reason through a decision', async () => {
    await RESEARCH_MEMORY_HANDLERS['research memory reject'](
      context({
        id: 'mem-3',
        reason: 'insufficient_evidence',
        'user-said': 'no, one run is not enough'
      })
    )
    expect(harness.runHarness).toHaveBeenCalledWith(
      [
        'memory',
        'reject',
        '--id=mem-3',
        '--reason=insufficient_evidence',
        '--user-said=no, one run is not enough'
      ],
      '/proj',
      null
    )
  })

  it('maps recall and edit flags, including repeated excludes and switches', async () => {
    await RESEARCH_MEMORY_HANDLERS['research memory recall'](
      context({ query: 'bf16 warmup', strong: true, limit: '2', exclude: 'mem-1\u0000mem-2' })
    )
    expect(harness.runHarness.mock.calls[0][0]).toEqual([
      'memory',
      'recall',
      '--query=bf16 warmup',
      '--limit=2',
      '--exclude=mem-1',
      '--exclude=mem-2',
      '--strong'
    ])
    await RESEARCH_MEMORY_HANDLERS['research memory edit'](
      context({ id: 'mem-2', pin: true, keep: true })
    )
    expect(harness.runHarness.mock.calls[1][0]).toEqual([
      'memory',
      'edit',
      '--id=mem-2',
      '--pin',
      '--keep'
    ])
  })
})
