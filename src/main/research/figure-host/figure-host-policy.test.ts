import { describe, expect, it } from 'vitest'
import {
  DESKTOP_FRESH_MS,
  REQUEST_GRACE_MS,
  desktopRendered,
  hostTakesRequest,
  knownHostFailure,
  stampFresh
} from './figure-host-policy'

const now = Date.parse('2026-12-15T12:00:00Z')
const ago = (ms: number): string => new Date(now - ms).toISOString()

describe('who draws a preview, the desktop or the host', () => {
  it('counts a desktop stamp from the last 75 s, and nothing else', () => {
    expect(stampFresh(ago(10_000), now)).toBe(true)
    expect(stampFresh(ago(DESKTOP_FRESH_MS + 1), now)).toBe(false)
    expect(stampFresh('not a date', now)).toBe(false)
    expect(stampFresh(undefined, now)).toBe(false)
    // A clock far ahead is no stamp either.
    expect(stampFresh(new Date(now + 10 * 60_000).toISOString(), now)).toBe(false)
  })

  it('leaves a fresh request to a desktop that is rendering, and takes one it left', () => {
    expect(hostTakesRequest({ desktopFresh: true, requestedAt: now - 2000, now })).toBe(false)
    expect(hostTakesRequest({ desktopFresh: true, requestedAt: now - REQUEST_GRACE_MS, now })).toBe(
      true
    )
    expect(hostTakesRequest({ desktopFresh: false, requestedAt: now, now })).toBe(true)
  })

  it("never replaces a desktop render of this version with the server's draft", () => {
    expect(desktopRendered({ sceneSha256: 'a', renderer: 'background' }, 'a')).toBe(true)
    expect(desktopRendered({ sceneSha256: 'a' }, 'a')).toBe(true)
    expect(desktopRendered({ sceneSha256: 'a', renderer: 'host' }, 'a')).toBe(false)
    expect(desktopRendered({ sceneSha256: 'b', renderer: 'editor' }, 'a')).toBe(false)
    expect(desktopRendered({ sceneSha256: 'a', failure: { message: 'x' } }, 'a')).toBe(false)
    expect(desktopRendered(null, 'a')).toBe(false)
  })

  it('remembers only failures of this version that another try would repeat', () => {
    expect(knownHostFailure({ failure: { sceneSha256: 'a', retryable: false } }, 'a')).toBe(true)
    expect(knownHostFailure({ failure: { sceneSha256: 'a', retryable: true } }, 'a')).toBe(false)
    expect(knownHostFailure({ failure: { sceneSha256: 'b', retryable: false } }, 'a')).toBe(false)
    expect(knownHostFailure({}, 'a')).toBe(false)
  })
})
