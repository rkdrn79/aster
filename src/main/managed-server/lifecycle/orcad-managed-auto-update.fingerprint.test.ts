import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  emptyOrcadActivationRecord,
  type OrcadActivationRecord
} from '../activation/orcad-activation-record'

const SAME = 'a'.repeat(64)
const OTHER = 'b'.repeat(64)

const mocks = vi.hoisted(() => {
  const state: { record: OrcadActivationRecord | null } = { record: null }
  return {
    state,
    localFingerprint: vi.fn((_slot: string): string | null => null),
    remoteFingerprint: vi.fn(
      async (_target: unknown, _version: string): Promise<string | null> => null
    ),
    runUpdate: vi.fn()
  }
})

vi.mock('../../ssh/orcad-runtime-maintenance', () => ({
  withManagedOrcadLifecycle: (
    _userData: string,
    _selector: string,
    run: (managed: unknown) => Promise<unknown>
  ) => run({ environment: { id: 'env-1' }, deployment: { sshTargetId: 'ssh-1' } }),
  runManagedOrcadUpdate: mocks.runUpdate
}))
vi.mock('./orcad-managed-runtime-context', () => ({
  requireManagedOrcadEnvironment: () => ({ environment: { id: 'env-1' }, deployment: {} }),
  resolveLinkedOrcadContext: async () => ({
    activationRecord: mocks.state.record,
    serverTarget: 'linux-x64',
    connection: {},
    host: { os: 'linux', arch: 'x64', pathFlavor: 'posix' },
    remoteHome: '/home/someone'
  })
}))
vi.mock('./orcad-managed-migration-status', () => ({
  findIncompleteManagedOrcadMigration: () => null
}))
vi.mock('../../orcad/orcad-artifact-materializer', () => ({
  materializeOrcadArtifact: async () => '/cache/orcad'
}))
vi.mock('../install/remote-versioned-install', () => ({
  readLocalFullVersion: () => '0.1.0+new'
}))
vi.mock('../../orcad/orcad-slot-fingerprint', () => ({
  readLocalOrcadFunctionFingerprint: mocks.localFingerprint
}))
vi.mock('../install/orcad-remote-fingerprint', () => ({
  readRemoteOrcadFunctionFingerprint: mocks.remoteFingerprint
}))

import {
  autoUpdateManagedOrcadEnvironment,
  readManagedOrcadUpdatePlan,
  resetBundledOrcadVersionsForTests
} from './orcad-managed-auto-update'

const run = (intent?: 'connect' | 'update', gate = vi.fn(() => ({ action: 'proceed' as const }))) =>
  autoUpdateManagedOrcadEnvironment('/user-data', {
    environmentId: 'env-1',
    appVersion: '1.4.9',
    failedBefore: () => false,
    onUpdating: vi.fn(),
    gate,
    ...(intent ? { intent } : {})
  })

describe('a desktop release that did not change the server', () => {
  beforeEach(() => {
    resetBundledOrcadVersionsForTests()
    mocks.state.record = {
      ...emptyOrcadActivationRecord(),
      active: '0.1.0+old',
      activeAppVersion: '1.4.8'
    }
    mocks.localFingerprint.mockReset().mockReturnValue(SAME)
    mocks.remoteFingerprint.mockReset().mockResolvedValue(SAME)
    mocks.runUpdate
      .mockReset()
      .mockResolvedValue({ outcome: 'updated', activeVersion: '0.1.0+new' })
  })

  it("compares the host's active slot and skips: no policy, no restart, no deferral", async () => {
    const gate = vi.fn(() => ({ action: 'proceed' as const }))
    await expect(run(undefined, gate)).resolves.toEqual({ outcome: 'skipped', reason: 'same-code' })
    expect(mocks.remoteFingerprint).toHaveBeenCalledWith(
      expect.objectContaining({ remoteHome: '/home/someone' }),
      '0.1.0+old'
    )
    expect(gate).not.toHaveBeenCalled()
    expect(mocks.runUpdate).not.toHaveBeenCalled()
  })

  it('updates a host whose code differs', async () => {
    mocks.remoteFingerprint.mockResolvedValue(OTHER)
    await expect(run()).resolves.toMatchObject({ outcome: 'updated' })
  })

  it('updates, once, a host from 1.4.7 or older that reports no fingerprint', async () => {
    mocks.remoteFingerprint.mockResolvedValue(null)
    await expect(run()).resolves.toMatchObject({ outcome: 'updated' })
    expect(mocks.runUpdate).toHaveBeenCalledTimes(1)
  })

  it('does not read the host when this build carries no fingerprint', async () => {
    mocks.localFingerprint.mockReturnValue(null)
    await expect(run()).resolves.toMatchObject({ outcome: 'updated' })
    expect(mocks.remoteFingerprint).not.toHaveBeenCalled()
  })

  it('does not read the host when it already runs this build', async () => {
    mocks.state.record = { ...emptyOrcadActivationRecord(), active: '0.1.0+new' }
    await expect(run()).resolves.toEqual({ outcome: 'skipped', reason: 'current' })
    expect(mocks.remoteFingerprint).not.toHaveBeenCalled()
  })

  it('lets Update now force the same code onto the host', async () => {
    await expect(run('update')).resolves.toMatchObject({ outcome: 'updated' })
    expect(mocks.remoteFingerprint).not.toHaveBeenCalled()
  })

  it('reports the host as current in the status read', async () => {
    const read = await readManagedOrcadUpdatePlan('/user-data', {
      environmentId: 'env-1',
      appVersion: '1.4.9',
      failedBefore: false
    })
    expect(read).toEqual({
      activeVersion: '0.1.0+old',
      candidateVersion: '0.1.0+new',
      plan: { action: 'skip', reason: 'same-code' }
    })
  })
})
