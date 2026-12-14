import { describe, expect, it } from 'vitest'
import type { ResearchRemotePhase } from '../../../../shared/research/research-remote-run'
import {
  researchRunRemoteFacts,
  researchRunRemotePhaseLabel,
  researchRunRemoteRouteLabel,
  researchRunRemoteTail,
  researchRunRemoteWaiting,
  researchRunRemoteWaitingLabel
} from './research-run-remote-text'

describe('run remote text', () => {
  it('keeps only the server and the phase of a remote block', () => {
    const block: { server: string; phase: 'running'; jobId: string } = {
      server: 'Beta',
      phase: 'running',
      jobId: '1'
    }
    expect(researchRunRemoteFacts(block)).toEqual({ server: 'Beta', phase: 'running' })
    expect(researchRunRemoteFacts({ ...block, route: 'relay' })).toEqual({
      server: 'Beta',
      phase: 'running',
      route: 'relay'
    })
    expect(researchRunRemoteFacts({ ...block, route: null })).toEqual({
      server: 'Beta',
      phase: 'running'
    })
    expect(researchRunRemoteFacts(undefined)).toBeNull()
    expect(researchRunRemoteFacts(null)).toBeNull()
  })

  it('says a Run is on its way until it starts on the other server', () => {
    const waiting = (phase: Parameters<typeof researchRunRemotePhaseLabel>[0]) =>
      researchRunRemoteWaiting({ server: 'Beta', phase })
    const before: ResearchRemotePhase[] = ['placing', 'shipping', 'queued']
    const after: ResearchRemotePhase[] = ['running', 'ended', 'failed-to-start']
    expect(before.map(waiting)).toEqual([true, true, true])
    expect(after.map(waiting)).toEqual([false, false, false])
    expect(researchRunRemoteWaitingLabel({ server: 'Beta', phase: 'shipping' })).toBe(
      'Sending to Beta'
    )
    expect(researchRunRemoteWaitingLabel({ server: 'Beta', phase: 'placing' })).toBe(
      'Sending to Beta'
    )
    expect(researchRunRemoteWaitingLabel({ server: 'Beta', phase: 'queued' })).toBe(
      'Queued on Beta'
    )
  })

  it('names the server quietly once the Run runs, ended or could not start there', () => {
    expect(researchRunRemoteTail({ server: 'Beta', phase: 'running' })).toBe('on Beta')
    expect(researchRunRemoteTail({ server: 'Beta', phase: 'ended' })).toBe('on Beta')
    expect(researchRunRemoteTail({ server: 'Beta', phase: 'failed-to-start' })).toBe(
      'could not start on Beta'
    )
  })

  it('adds the relay to the tail of a Run the home server sent through it', () => {
    expect(researchRunRemoteTail({ server: 'Beta', phase: 'running', route: 'relay' })).toBe(
      'on Beta · relay'
    )
    expect(researchRunRemoteTail({ server: 'Beta', phase: 'ended', route: 'desktop' })).toBe(
      'on Beta'
    )
    expect(
      researchRunRemoteTail({ server: 'Beta', phase: 'failed-to-start', route: 'relay' })
    ).toBe('could not start on Beta')
  })

  it('names the route in the details, and a Run without one went through the desktop', () => {
    expect(researchRunRemoteRouteLabel('relay')).toBe('Through your relay')
    expect(researchRunRemoteRouteLabel('desktop')).toBe('Through the Aster desktop')
    expect(researchRunRemoteRouteLabel(undefined)).toBe('Through the Aster desktop')
  })

  it('has a plain word for every phase', () => {
    expect(
      (['placing', 'shipping', 'queued', 'running', 'ended', 'failed-to-start'] as const).map(
        researchRunRemotePhaseLabel
      )
    ).toEqual([
      'Waiting to be sent',
      'Sending the code',
      'Queued',
      'Running',
      'Ended',
      'Could not start'
    ])
  })
})
