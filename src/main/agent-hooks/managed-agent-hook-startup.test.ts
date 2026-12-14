import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  install: vi.fn(),
  deliverSkills: vi.fn(async () => [])
}))

vi.mock('../skills/aster-skill-delivery-local', () => ({
  deliverLocalAsterSkills: mocks.deliverSkills
}))
vi.mock('./install-telemetry', () => ({ recordManagedHookInstallFailure: vi.fn() }))
vi.mock('./managed-agent-hook-controls', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  installManagedAgentHooks: mocks.install
}))

import { reconcileStartupManagedAgentHooks } from './managed-agent-hook-startup'

type InstallOptions = {
  agents?: readonly string[]
  claudeVersionProbeTimeoutMs?: number
  onClaudeVersionUnresolved?: () => void
}

function start(isQuitting = () => false) {
  reconcileStartupManagedAgentHooks({
    getSettings: () => ({ agentCmdOverrides: {} }),
    isQuitting,
    shouldHydrateShellPath: false
  })
}

function lastOptions(): InstallOptions {
  return mocks.install.mock.calls.at(-1)?.[1]
}

describe('startup hook install with a Claude version that does not resolve', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.install.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks again later for Claude alone, with a longer probe, until the version resolves', async () => {
    mocks.install.mockImplementation(async (_settings, options: InstallOptions) => {
      // The first two passes cannot tell the version; the third can.
      if (mocks.install.mock.calls.length < 3) {
        options.onClaudeVersionUnresolved?.()
      }
      return []
    })

    start()
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.install).toHaveBeenCalledTimes(1)
    expect(lastOptions().agents).toBeUndefined()

    await vi.advanceTimersByTimeAsync(20_000)
    expect(mocks.install).toHaveBeenCalledTimes(2)
    expect(lastOptions()).toMatchObject({ agents: ['claude'], claudeVersionProbeTimeoutMs: 20_000 })

    await vi.advanceTimersByTimeAsync(90_000)
    expect(mocks.install).toHaveBeenCalledTimes(3)

    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(mocks.install).toHaveBeenCalledTimes(3)
  })

  it('gives up after the last scheduled pass', async () => {
    mocks.install.mockImplementation(async (_settings, options: InstallOptions) => {
      options.onClaudeVersionUnresolved?.()
      return []
    })

    start()
    await vi.advanceTimersByTimeAsync(20 * 60_000)

    expect(mocks.install).toHaveBeenCalledTimes(4)
  })

  it('schedules nothing when the first pass resolved the version', async () => {
    mocks.install.mockResolvedValue([])

    start()
    await vi.advanceTimersByTimeAsync(20 * 60_000)

    expect(mocks.install).toHaveBeenCalledTimes(1)
  })

  it('stays quiet once the app is quitting', async () => {
    let quitting = false
    mocks.install.mockImplementation(async (_settings, options: InstallOptions) => {
      options.onClaudeVersionUnresolved?.()
      return []
    })

    start(() => quitting)
    await vi.advanceTimersByTimeAsync(0)
    quitting = true
    await vi.advanceTimersByTimeAsync(20 * 60_000)

    expect(mocks.install).toHaveBeenCalledTimes(1)
  })
})
