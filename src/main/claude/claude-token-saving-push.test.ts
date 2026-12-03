import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CLAUDE_TOKEN_SAVING } from '../../shared/claude-token-saving'
import type { GlobalSettings } from '../../shared/global-settings-types'

type Target = { id: string; label: string; orcadFence?: { environmentId: string } }

const state = vi.hoisted(() => {
  const targets: Target[] = []
  return { targets, connected: new Set<string>() }
})

vi.mock('../ssh/targets/ssh-target-registry', () => ({
  listRegisteredSshTargets: () => state.targets,
  getSshConnectionManager: () => ({
    getConnection: (id: string) => ({
      getState: () => ({ status: state.connected.has(id) ? 'connected' : 'disconnected' })
    })
  })
}))

const callRuntimeEnvironment = vi.hoisted(() => vi.fn())
vi.mock('../ipc/runtime-environments/runtime-environment-transport-routing', () => ({
  callRuntimeEnvironment
}))
vi.mock('../../shared/runtime-environment-store', () => ({
  resolveEnvironment: (_path: string, id: string) => ({
    id,
    runtimeId: `runtime-${id}`,
    pairingRevision: 1
  })
}))
vi.mock('../persistence/loading-store/user-data-path', () => ({
  getCanonicalUserDataPath: () => '/tmp/aster-user-data'
}))

import {
  installClaudeTokenSavingPush,
  isOlderServerTokenSavingRefusal,
  pushClaudeTokenSavingOnce
} from './claude-token-saving-push'

const HAIKU = { ...DEFAULT_CLAUDE_TOKEN_SAVING, subagentModel: 'haiku' as const }

describe('Token saving push to SSH hosts', () => {
  beforeEach(() => {
    state.targets.length = 0
    state.connected.clear()
    callRuntimeEnvironment.mockReset()
  })

  it("sends the desktop's settings to the host's orcad as a settings update", async () => {
    state.targets.push({ id: 'gpu-1', label: 'GPU', orcadFence: { environmentId: 'env-1' } })
    callRuntimeEnvironment.mockResolvedValue({ ok: true, result: {} })
    await expect(pushClaudeTokenSavingOnce('gpu-1', { claudeTokenSaving: HAIKU })).resolves.toBe(
      'pushed'
    )
    expect(callRuntimeEnvironment).toHaveBeenCalledWith(
      '/tmp/aster-user-data',
      'env-1',
      'settings.update',
      { claudeTokenSaving: HAIKU },
      expect.any(Number),
      1,
      undefined,
      { expectedEnvironmentRuntimeId: 'runtime-env-1' }
    )
  })

  it('skips a host without an Aster server and notes an older one', async () => {
    state.targets.push({ id: 'plain', label: 'Plain' })
    await expect(pushClaudeTokenSavingOnce('plain', {})).resolves.toBe('no-server')
    state.targets.push({ id: 'old', label: 'Old', orcadFence: { environmentId: 'env-old' } })
    callRuntimeEnvironment.mockResolvedValue({
      ok: false,
      error: { code: 'invalid_argument', message: 'Unrecognized key: "claudeTokenSaving"' }
    })
    await expect(pushClaudeTokenSavingOnce('old', {})).resolves.toBe('older-server')
    expect(isOlderServerTokenSavingRefusal({ code: 'runtime_unavailable', message: 'x' })).toBe(
      false
    )
  })

  it('re-pushes to connected hosts only when Token saving changes', async () => {
    state.targets.push(
      { id: 'on', label: 'On', orcadFence: { environmentId: 'env-on' } },
      { id: 'off', label: 'Off', orcadFence: { environmentId: 'env-off' } }
    )
    state.connected.add('on')
    callRuntimeEnvironment.mockResolvedValue({ ok: true, result: {} })
    let listener: ((updates: Partial<GlobalSettings>) => void) | undefined
    installClaudeTokenSavingPush({
      getSettings: () => ({ claudeTokenSaving: HAIKU }),
      onSettingsChanged: (next) => {
        listener = next
        return () => {}
      }
    })
    listener?.({ promptCacheTimerEnabled: true })
    listener?.({ claudeTokenSaving: HAIKU })
    await vi.waitFor(() => expect(callRuntimeEnvironment).toHaveBeenCalledTimes(1))
    expect(callRuntimeEnvironment.mock.calls[0][1]).toBe('env-on')
  })
})
