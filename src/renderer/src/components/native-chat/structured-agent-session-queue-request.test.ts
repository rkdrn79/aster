import { describe, expect, it } from 'vitest'
import {
  structuredAgentSessionFollowUpRoute,
  structuredAgentSessionNewSendsQueue,
  structuredAgentSessionQueueRequest,
  structuredAgentSessionSteerBlock
} from './structured-agent-session-queue-request'

const CAPABLE = { capability: 'supported', enabled: true } as const
const RUNNING_TURN = {
  steering: 'inject',
  stopping: false,
  commandRunning: false,
  commandWaiting: false,
  promptPending: false,
  queueSendsNext: false
} as const

describe('a message sent while the agent works', () => {
  it('steers into the running turn by default, where the agent takes it', () => {
    const queue = { ...CAPABLE, steerBlocked: structuredAgentSessionSteerBlock(RUNNING_TURN) }
    expect(structuredAgentSessionFollowUpRoute(queue, { text: 'also check the tests' })).toBe(
      'direct'
    )
    expect(structuredAgentSessionQueueRequest(queue, { text: 'also check the tests' })).toBe(
      undefined
    )
    expect(structuredAgentSessionNewSendsQueue(queue)).toBe(false)
    // The setting absent is the same as steer.
    expect(structuredAgentSessionNewSendsQueue(CAPABLE)).toBe(false)
  })

  it('queues for after the turn when the person holds the queue key, or chose queueing', () => {
    expect(structuredAgentSessionQueueRequest(CAPABLE, { text: 'next', queue: true })).toBe(
      'queue-if-active'
    )
    expect(
      structuredAgentSessionQueueRequest({ ...CAPABLE, followUp: 'queue' }, { text: 'next' })
    ).toBe('queue-if-active')
    expect(structuredAgentSessionNewSendsQueue({ ...CAPABLE, followUp: 'queue' })).toBe(true)
  })

  it('queues a slash command, which a running turn would read as plain text', () => {
    expect(structuredAgentSessionQueueRequest(CAPABLE, { text: '  /review the diff' })).toBe(
      'queue-if-active'
    )
  })

  it.each([
    ['an agent that holds mid-turn messages itself', { steering: 'queue' as const }, 'agent'],
    ['an agent whose host has not said it takes them', { steering: undefined }, 'agent'],
    ['a turn being stopped', { stopping: true }, 'stopping'],
    ['a running /compact', { commandRunning: true }, 'command'],
    ['a command waiting in the queue ahead', { commandWaiting: true }, 'command'],
    ['a card waiting on the person', { promptPending: true }, 'prompt'],
    ['a queue about to send its next card', { queueSendsNext: true }, 'queueSendsNext']
  ] as const)('falls back to the queue for %s', (_case, turn, reason) => {
    const steerBlocked = structuredAgentSessionSteerBlock({ ...RUNNING_TURN, ...turn })
    expect(steerBlocked).toBe(reason)
    expect(structuredAgentSessionQueueRequest({ ...CAPABLE, steerBlocked }, { text: 'hi' })).toBe(
      'queue-if-active'
    )
    expect(structuredAgentSessionNewSendsQueue({ ...CAPABLE, steerBlocked })).toBe(true)
  })

  // A host that does not queue, or has not said yet, or a queue a pending prompt this build cannot
  // answer would hold for good: the send goes straight in, as before, whatever was asked.
  it.each([
    { capability: 'supported' as const, enabled: false },
    { capability: 'unsupported' as const, enabled: true },
    { capability: 'unknown' as const, enabled: true }
  ])('goes in directly where it cannot be queued (%o)', (queue) => {
    const blocked = { ...queue, followUp: 'queue' as const, steerBlocked: 'agent' as const }
    expect(structuredAgentSessionQueueRequest(blocked, { text: '/compact', queue: true })).toBe(
      undefined
    )
    expect(structuredAgentSessionNewSendsQueue(blocked)).toBe(false)
  })
})
