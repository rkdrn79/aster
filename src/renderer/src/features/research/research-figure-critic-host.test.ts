import { describe, expect, it, vi } from 'vitest'

vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: vi.fn() }))
vi.mock('@/runtime/structured-agent-session-owner', () => ({
  structuredAgentSessionTargetForHost: () => null
}))

const { forgetHostWorkerAnswers, hostStartsArtDirectors, probeHostWorkers } =
  await import('./research-figure-critic-host')

describe('whether the host starts art directors', () => {
  const owner = { hostId: 'runtime:vega', workspaceId: 'w1' }

  it('remembers a host that answers for a few minutes, and a host that does not for less', async () => {
    forgetHostWorkerAnswers()
    let now = 0
    const probe = vi.fn(async () => true)
    expect(await hostStartsArtDirectors(owner, probe, () => now)).toBe(true)
    now += 4 * 60_000
    expect(await hostStartsArtDirectors(owner, probe, () => now)).toBe(true)
    expect(probe).toHaveBeenCalledTimes(1)
    now += 2 * 60_000
    await hostStartsArtDirectors(owner, probe, () => now)
    expect(probe).toHaveBeenCalledTimes(2)

    forgetHostWorkerAnswers()
    const no = vi.fn(async () => false)
    expect(await hostStartsArtDirectors(owner, no, () => 0)).toBe(false)
    await hostStartsArtDirectors(owner, no, () => 20_000)
    expect(no).toHaveBeenCalledTimes(1)
    await hostStartsArtDirectors(owner, no, () => 31_000)
    expect(no).toHaveBeenCalledTimes(2)
  })

  it('treats a host no runtime serves (an SSH host) as one that cannot', async () => {
    expect(await probeHostWorkers('ssh:alpha', 'w1')).toBe(false)
  })
})
