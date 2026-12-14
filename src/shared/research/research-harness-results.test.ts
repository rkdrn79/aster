import { describe, expect, it } from 'vitest'
import { researchHarnessRunListSchema } from './research-harness-results'

const run = { experiment: 'lora', id: 'seed-2', name: 'seed-2', state: 'running' }

describe('run list from the harness', () => {
  it('carries where a Run was sent to another server', () => {
    const { runs } = researchHarnessRunListSchema.parse({
      runs: [{ ...run, remote: { server: 'Beta', phase: 'queued' } }]
    })
    expect(runs[0]?.remote).toEqual({ server: 'Beta', phase: 'queued' })
  })

  it('reads an older harness, and a remote block it does not understand, as a Run kept at home', () => {
    const { runs } = researchHarnessRunListSchema.parse({
      runs: [run, { ...run, id: 'a', remote: null }, { ...run, id: 'b', remote: { server: 7 } }]
    })
    expect(runs.map((entry) => entry.remote ?? null)).toEqual([null, null, null])
  })
})
