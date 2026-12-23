import { describe, expect, it } from 'vitest'
import type { ResearchRunEndEvent } from '../../../shared/research/research-inbox'
import { createResearchRunOrganizer } from './research-run-organize-on-end'

function ended(project: string, run: string): ResearchRunEndEvent {
  return {
    v: 1,
    project,
    worktreeId: 'wt-1',
    experiment: run.split('/')[0],
    run,
    state: 'succeeded',
    jobState: null,
    reason: null,
    source: 'manifest',
    endedAt: '2026-12-22T00:00:00.000Z'
  }
}

describe('organizing Runs as they end', () => {
  it('organizes one Run of a project at a time, and projects side by side', async () => {
    const log: string[] = []
    const gates = new Map<string, () => void>()
    const organize = createResearchRunOrganizer({
      organize: (_worktreeId, run) => {
        log.push(`start ${run}`)
        return new Promise<void>((resolve) => {
          gates.set(run, () => {
            log.push(`end ${run}`)
            resolve()
          })
        })
      }
    })
    const results = [
      organize(ended('/p', 'sweep/run-1')),
      organize(ended('/p', 'sweep/run-2')),
      organize(ended('/q', 'other/run-1'))
    ]
    await new Promise((resolve) => setImmediate(resolve))
    expect(log).toEqual(['start sweep/run-1', 'start other/run-1'])
    gates.get('sweep/run-1')?.()
    await new Promise((resolve) => setImmediate(resolve))
    expect(log.at(-1)).toBe('start sweep/run-2')
    gates.get('sweep/run-2')?.()
    gates.get('other/run-1')?.()
    expect(await Promise.all(results)).toEqual(['organized', 'organized', 'organized'])
  })

  it('goes on with the next Run after one fails', async () => {
    const organize = createResearchRunOrganizer({
      organize: async (_worktreeId, run) => {
        if (run.endsWith('bad')) {
          throw new Error('unreadable')
        }
      }
    })
    const results = await Promise.all([
      organize(ended('/p', 'sweep/bad')),
      organize(ended('/p', 'sweep/good'))
    ])
    expect(results).toEqual(['failed', 'organized'])
  })
})
