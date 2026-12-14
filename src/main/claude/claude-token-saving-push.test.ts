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
  isOlderServerKeyRefusal,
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
    await expect(pushClaudeTokenSavingOnce('gpu-1', { claudeTokenSaving: HAIKU })).resolves.toEqual(
      { outcome: 'pushed', leftOut: [] }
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

  it('carries "When jobs end" in the same update once the desktop has set it', async () => {
    state.targets.push({ id: 'gpu-1', label: 'GPU', orcadFence: { environmentId: 'env-1' } })
    callRuntimeEnvironment.mockResolvedValue({ ok: true, result: {} })
    await expect(
      pushClaudeTokenSavingOnce('gpu-1', {
        claudeTokenSaving: HAIKU,
        researchWatchWakeMode: 'notify'
      })
    ).resolves.toMatchObject({ outcome: 'pushed' })
    expect(callRuntimeEnvironment.mock.calls[0][3]).toEqual({
      claudeTokenSaving: HAIKU,
      researchWatchWakeMode: 'notify'
    })
    // An unknown saved value reads as the default rather than reaching the server.
    await pushClaudeTokenSavingOnce('gpu-1', JSON.parse('{"researchWatchWakeMode":"bogus"}'))
    expect(callRuntimeEnvironment.mock.calls[1][3]).toMatchObject({
      researchWatchWakeMode: 'batch'
    })
  })

  it('keeps Token saving flowing to a server that predates "When jobs end"', async () => {
    state.targets.push({ id: 'old', label: 'Old', orcadFence: { environmentId: 'env-old' } })
    callRuntimeEnvironment
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'invalid_argument', message: 'Unrecognized key: "researchWatchWakeMode"' }
      })
      .mockResolvedValueOnce({ ok: true, result: {} })
    await expect(
      pushClaudeTokenSavingOnce('old', { claudeTokenSaving: HAIKU, researchWatchWakeMode: 'batch' })
    ).resolves.toEqual({ outcome: 'pushed-partly', leftOut: ['researchWatchWakeMode'] })
    expect(callRuntimeEnvironment).toHaveBeenCalledTimes(2)
    expect(callRuntimeEnvironment.mock.calls[1][3]).toEqual({ claudeTokenSaving: HAIKU })
    expect(
      isOlderServerKeyRefusal(
        { code: 'invalid_argument', message: 'Unrecognized key: "x"' },
        'researchWatchWakeMode'
      )
    ).toBe(false)
  })

  it('carries the Model by work chains and the optional skills in the same update', async () => {
    state.targets.push({ id: 'gpu-1', label: 'GPU', orcadFence: { environmentId: 'env-1' } })
    callRuntimeEnvironment.mockResolvedValue({ ok: true, result: {} })
    const chains = { writing: { claude: [{ model: 'claude-sonnet-5-5', effort: 'high' }] } }
    await expect(
      pushClaudeTokenSavingOnce('gpu-1', {
        claudeTokenSaving: HAIKU,
        researchModelChains: chains,
        optionalAsterSkills: ['aster-linear', 'aster-jira']
      })
    ).resolves.toEqual({ outcome: 'pushed', leftOut: [] })
    // Skills go in catalog order, so a reordered list is not a change.
    expect(callRuntimeEnvironment.mock.calls[0][3]).toEqual({
      claudeTokenSaving: HAIKU,
      researchModelChains: chains,
      optionalAsterSkills: ['aster-jira', 'aster-linear']
    })
    // Clearing both is a push too: the server must stop following the old values.
    await pushClaudeTokenSavingOnce('gpu-1', {
      claudeTokenSaving: HAIKU,
      researchModelChains: {},
      optionalAsterSkills: []
    })
    expect(callRuntimeEnvironment.mock.calls[1][3]).toMatchObject({
      researchModelChains: {},
      optionalAsterSkills: []
    })
  })

  it('keeps what an older server knows when it refuses the newer keys, one retry per refusal', async () => {
    const known = new Set(['claudeTokenSaving', 'researchWatchWakeMode'])
    // A fake orcad on the previous release: a strict settings schema that names what it refuses.
    callRuntimeEnvironment.mockImplementation(
      async (_path: string, _id: string, _method: string, params: Record<string, unknown>) => {
        const unknown = Object.keys(params).filter((key) => !known.has(key))
        return unknown.length === 0
          ? { ok: true, result: {} }
          : {
              ok: false,
              error: {
                code: 'invalid_argument',
                message: `Unrecognized keys: ${unknown.map((key) => `"${key}"`).join(', ')}`
              }
            }
      }
    )
    state.targets.push({ id: 'old', label: 'Old', orcadFence: { environmentId: 'env-old' } })
    await expect(
      pushClaudeTokenSavingOnce('old', {
        claudeTokenSaving: HAIKU,
        researchWatchWakeMode: 'notify',
        researchModelChains: { writing: { codex: [{ model: 'gpt-6-astra' }] } },
        optionalAsterSkills: ['aster-jira']
      })
    ).resolves.toEqual({
      outcome: 'pushed-partly',
      leftOut: ['researchModelChains', 'optionalAsterSkills']
    })
    expect(callRuntimeEnvironment).toHaveBeenCalledTimes(2)
    expect(callRuntimeEnvironment.mock.calls[1][3]).toEqual({
      claudeTokenSaving: HAIKU,
      researchWatchWakeMode: 'notify'
    })
  })

  it('walks down to older-server when only Token saving is unknown too', async () => {
    state.targets.push({ id: 'ancient', label: 'Ancient', orcadFence: { environmentId: 'env-a' } })
    callRuntimeEnvironment
      .mockResolvedValueOnce({
        ok: false,
        error: {
          code: 'invalid_argument',
          message: 'Unrecognized keys: "claudeTokenSaving", "optionalAsterSkills"'
        }
      })
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'invalid_argument', message: 'Unrecognized key: "claudeTokenSaving"' }
      })
    await expect(
      pushClaudeTokenSavingOnce('ancient', {
        claudeTokenSaving: HAIKU,
        optionalAsterSkills: ['aster-jira']
      })
    ).resolves.toMatchObject({ outcome: 'older-server' })
    expect(callRuntimeEnvironment).toHaveBeenCalledTimes(2)
  })

  it('does not hide a real failure behind the fallback', async () => {
    state.targets.push({ id: 'bad', label: 'Bad', orcadFence: { environmentId: 'env-bad' } })
    callRuntimeEnvironment.mockResolvedValue({
      ok: false,
      error: { code: 'runtime_unavailable', message: 'store is closed' }
    })
    await expect(
      pushClaudeTokenSavingOnce('bad', { claudeTokenSaving: HAIKU, optionalAsterSkills: [] })
    ).rejects.toThrow('store is closed')
  })

  it('skips a host without an Aster server and notes an older one', async () => {
    state.targets.push({ id: 'plain', label: 'Plain' })
    await expect(pushClaudeTokenSavingOnce('plain', {})).resolves.toMatchObject({
      outcome: 'no-server'
    })
    state.targets.push({ id: 'old', label: 'Old', orcadFence: { environmentId: 'env-old' } })
    callRuntimeEnvironment.mockResolvedValue({
      ok: false,
      error: { code: 'invalid_argument', message: 'Unrecognized key: "claudeTokenSaving"' }
    })
    await expect(pushClaudeTokenSavingOnce('old', {})).resolves.toMatchObject({
      outcome: 'older-server'
    })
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
    // "When jobs end" travels with it, so a change to either re-pushes.
    listener?.({ researchWatchWakeMode: 'immediate' })
    await vi.waitFor(() => expect(callRuntimeEnvironment).toHaveBeenCalledTimes(2))
    listener?.({ researchModelChains: {} })
    await vi.waitFor(() => expect(callRuntimeEnvironment).toHaveBeenCalledTimes(3))
    listener?.({ optionalAsterSkills: ['aster-jira'] })
    await vi.waitFor(() => expect(callRuntimeEnvironment).toHaveBeenCalledTimes(4))
  })
})
