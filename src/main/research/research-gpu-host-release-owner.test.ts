import { describe, expect, it, vi } from 'vitest'
import {
  createResearchGpuHostReleaseCheck,
  HOST_DOES_NOT_OWN_RELEASE_FRESH_MS,
  HOST_OWNS_RELEASE_FRESH_MS
} from './research-gpu-host-release-owner'

// The desktop leaves a host to its own server only while the server says it releases for it, and
// takes it back as soon as the server stops saying so (it is down, older, or its limits are off).

vi.mock('./research-gpu-policy-push', () => ({ callResearchHostOrcad: vi.fn() }))

function rig(answers: (boolean | Error)[]) {
  let now = 1_000_000
  const ask = vi.fn(async () => {
    const next = answers.shift() ?? false
    if (next instanceof Error) {
      throw next
    }
    return next
  })
  const check = createResearchGpuHostReleaseCheck(ask, () => now)
  return { ask, check, advance: (ms: number) => (now += ms) }
}

describe('who releases a host’s held jobs', () => {
  it('skips a host whose server says it releases, without asking again for a few minutes', async () => {
    const { ask, check, advance } = rig([true, true])
    expect(await check('ssh-vega')).toBe(true)
    advance(HOST_OWNS_RELEASE_FRESH_MS - 1)
    expect(await check('ssh-vega')).toBe(true)
    expect(ask).toHaveBeenCalledTimes(1)
    advance(2)
    expect(await check('ssh-vega')).toBe(true)
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('releases from the desktop when the server does not answer, and asks again soon', async () => {
    const { ask, check, advance } = rig([new Error('not connected'), true])
    expect(await check('ssh-vega')).toBe(false)
    advance(HOST_DOES_NOT_OWN_RELEASE_FRESH_MS - 1)
    expect(await check('ssh-vega')).toBe(false)
    expect(ask).toHaveBeenCalledTimes(1)
    advance(2)
    expect(await check('ssh-vega')).toBe(true)
  })

  it('answers per host', async () => {
    const { check } = rig([true, false])
    expect(await check('ssh-vega')).toBe(true)
    expect(await check('ssh-beta')).toBe(false)
  })
})
