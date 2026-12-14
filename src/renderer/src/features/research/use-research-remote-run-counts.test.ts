import { describe, expect, it } from 'vitest'
import { countRemoteRuns } from './use-research-remote-run-counts'

describe('countRemoteRuns', () => {
  it('counts Runs on their way to a server, queued there or running there, by server', () => {
    const counts = countRemoteRuns([
      { remote: { server: 'Beta', phase: 'placing' } },
      { remote: { server: 'Beta', phase: 'shipping' } },
      { remote: { server: 'beta ', phase: 'queued' } },
      { remote: { server: 'Beta', phase: 'running' } },
      { remote: { server: 'ALPHA', phase: 'running' } }
    ])
    expect(Object.fromEntries(counts)).toEqual({ beta: 4, alpha: 1 })
  })

  it('leaves out Runs that ended or never started there, and Runs kept at home', () => {
    const counts = countRemoteRuns([
      { remote: { server: 'Beta', phase: 'ended' } },
      { remote: { server: 'Beta', phase: 'failed-to-start' } },
      { remote: null },
      {}
    ])
    expect(counts.size).toBe(0)
  })
})
