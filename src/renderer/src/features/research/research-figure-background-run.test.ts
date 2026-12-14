import { describe, expect, it } from 'vitest'
import {
  EDITOR_GRACE_MS,
  RETRY_DELAYS_MS,
  createFigureBackgroundRunner,
  type FigureRunnerDeps
} from './research-figure-background-run'
import { FigureRenderError } from './research-figure-preview-check'
import { RenderTimeoutError, type FigureRenderJob } from './research-figure-render-queue'
import type { FigureTarget } from './research-figures-export'

const target: FigureTarget = {
  owner: { hostId: 'ssh:alpha', workspaceId: 'w1', workspacePath: '/p' },
  folder: '.aster/figures',
  slug: 'method-overview'
}
const KEY = 'k'
const job = (attempt = 0): FigureRenderJob<FigureTarget> => ({
  key: KEY,
  value: target,
  priority: 1,
  dueAt: 0,
  queuedAt: 0,
  attempt
})
const signal = new AbortController().signal

function setup(render: FigureRunnerDeps['render'] = async () => 'rendered') {
  const reports: unknown[] = []
  const runner = createFigureBackgroundRunner({
    render,
    report: async (_target, failure) => {
      reports.push(failure)
    }
  })
  return { runner, reports }
}

describe('the background renderer around one render', () => {
  it('finishes a render that went through and waits for the editor that has the figure open', async () => {
    const { runner } = setup(async () => 'rendered')
    expect(await runner.run(job(), signal)).toBe('done')
    const open = setup(async () => 'deferred')
    expect(await open.runner.run(job(), signal)).toEqual({ retryInMs: EDITOR_GRACE_MS })
  })

  it('hands the request a harness is waiting on to the render, and the grace is over on a retry', async () => {
    const calls: Record<string, unknown>[] = []
    const { runner } = setup(async (_target, options) => {
      calls.push({ ...options })
      return 'rendered'
    })
    runner.noteRequest(KEY, 'a1b2c3d4')
    await runner.run(job(1), signal)
    expect(calls[0]).toMatchObject({ requestId: 'a1b2c3d4', editorGraceOver: true, signal })
    await runner.run(job(0), signal)
    expect(calls[1]).toMatchObject({ editorGraceOver: false })
    expect(calls[1]).not.toHaveProperty('requestId')
  })

  it('tells at once a failure another try would repeat, and does not retry it', async () => {
    const { runner, reports } = setup(async () => {
      throw new FigureRenderError('blank', 'Aster drew nothing usable: blank', false)
    })
    expect(
      await runner.fail(
        job(),
        new FigureRenderError('blank', 'Aster drew nothing usable: blank', false)
      )
    ).toBe('done')
    expect(reports).toEqual([
      {
        sceneSha256: null,
        message: 'Aster drew nothing usable: blank',
        kind: 'blank',
        retryable: false
      }
    ])
  })

  it('retries what may pass quietly, then tells when the retries are used up', async () => {
    const { runner, reports } = setup()
    const dropped = new Error('The host is not connected')
    expect(await runner.fail(job(), dropped)).toEqual({ retryInMs: RETRY_DELAYS_MS[0] })
    expect(await runner.fail(job(1), dropped)).toEqual({ retryInMs: RETRY_DELAYS_MS[1] })
    expect(reports).toEqual([])
    expect(await runner.fail(job(2), dropped)).toBe('done')
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ kind: 'connection', retryable: true })
  })

  it('tries a render that ran out of time once more, not twice: it holds a slot for minutes', async () => {
    const { runner, reports } = setup()
    const slow = new RenderTimeoutError(240_000)
    expect(await runner.fail(job(), slow)).toEqual({ retryInMs: RETRY_DELAYS_MS[0] })
    expect(await runner.fail(job(1), slow)).toBe('done')
    expect(reports).toEqual([
      expect.objectContaining({ kind: 'timeout', retryable: true, sceneSha256: null })
    ])
  })

  it('tells a harness that is waiting on a preview at once, and again at the end', async () => {
    const { runner, reports } = setup()
    runner.noteRequest(KEY, 'a1b2c3d4')
    const slow = new Error('RPC call timed out')
    expect(await runner.fail(job(), slow)).toEqual({ retryInMs: RETRY_DELAYS_MS[0] })
    expect(reports).toEqual([
      expect.objectContaining({ requestId: 'a1b2c3d4', retryable: true, kind: 'timeout' })
    ])
  })

  it('names the scene version the render was about when it got that far', async () => {
    const { runner, reports } = setup(async (_target, options) => {
      options.progress.sceneSha256 = 'abc123'
      throw new Error('boom')
    })
    await expect(runner.run(job(), signal)).rejects.toThrow('boom')
    await runner.fail(job(), new FigureRenderError('invalid', 'the file does not open', false))
    expect(reports[0]).toMatchObject({ sceneSha256: 'abc123' })
  })

  it('forgets a request once a render answered it', async () => {
    const calls: Record<string, unknown>[] = []
    const { runner } = setup(async (_target, options) => {
      calls.push({ ...options })
      return 'rendered'
    })
    runner.noteRequest(KEY, 'a1b2c3d4')
    await runner.run(job(), signal)
    await runner.run(job(), signal)
    expect(calls[1]).not.toHaveProperty('requestId')
  })
})
