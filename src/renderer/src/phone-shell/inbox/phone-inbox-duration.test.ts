import { describe, expect, it } from 'vitest'
import { phoneInboxDuration } from './phone-inbox-duration'

const MIN = 60_000

describe('how long something has waited', () => {
  it('reads minutes up to two hours, then hours up to two days, then days', () => {
    expect(phoneInboxDuration(10_000)).toBe('1m')
    expect(phoneInboxDuration(45 * MIN)).toBe('45m')
    expect(phoneInboxDuration(90 * MIN)).toBe('90m')
    expect(phoneInboxDuration(180 * MIN)).toBe('3h')
    expect(phoneInboxDuration(47 * 60 * MIN)).toBe('47h')
    expect(phoneInboxDuration(72 * 60 * MIN)).toBe('3d')
  })
})
