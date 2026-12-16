import { describe, expect, it } from 'vitest'
import { formatPhoneTimeAgo } from './phone-time-ago'

describe('formatPhoneTimeAgo', () => {
  const now = Date.parse('2026-12-16T12:00:00Z')

  it('reads like the compact English age label', () => {
    expect(formatPhoneTimeAgo(now - 5_000, now)).toBe('now')
    expect(formatPhoneTimeAgo(now - 5 * 60_000, now)).toBe('5m')
    expect(formatPhoneTimeAgo(now - 3 * 3_600_000, now)).toBe('3h')
    expect(formatPhoneTimeAgo(now - 2 * 86_400_000, now)).toBe('2d')
  })
})
