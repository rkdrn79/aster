import { beforeEach, describe, expect, it, vi } from 'vitest'

const reads = vi.hoisted(() => ({
  read: vi.fn(async (_target: unknown, _path: string, _max: number): Promise<unknown> => ({
    state: 'absent'
  }))
}))
vi.mock('./orcad-remote-record-file', () => ({ readBoundedOrcadRemoteRecord: reads.read }))

import { getRemoteHostPlatform } from '../../ssh/ssh-remote-platform'
import type { OrcadHostTransport } from '../../ssh/orcad-host-transport'
import {
  readRemoteOrcadFunctionFingerprint,
  resetRemoteOrcadFingerprintsForTests
} from './orcad-remote-fingerprint'

const target = {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the record read is mocked, so the transport is never called.
  conn: {} as OrcadHostTransport,
  host: getRemoteHostPlatform('linux-x64'),
  remoteHome: '/home/someone'
}
const FINGERPRINT = 'e'.repeat(64)

describe("reading the active slot's fingerprint off a host", () => {
  beforeEach(() => {
    resetRemoteOrcadFingerprintsForTests()
    reads.read.mockClear()
  })

  it("reads the version's own slot, once per version", async () => {
    reads.read.mockResolvedValueOnce({ state: 'present', raw: `${FINGERPRINT}\n` })
    await expect(readRemoteOrcadFunctionFingerprint(target, '0.1.0+abc')).resolves.toBe(FINGERPRINT)
    expect(reads.read.mock.lastCall?.[1]).toBe(
      '/home/someone/.orca-remote/orcad-0.1.0+abc/.fingerprint'
    )
    // An installed version never changes, so the next connect does not ask the host again.
    await expect(readRemoteOrcadFunctionFingerprint(target, '0.1.0+abc')).resolves.toBe(FINGERPRINT)
    expect(reads.read).toHaveBeenCalledTimes(1)
  })

  it('answers null for a slot from 1.4.7 or older, a garbled file, or a failed read', async () => {
    reads.read.mockResolvedValueOnce({ state: 'absent' })
    await expect(readRemoteOrcadFunctionFingerprint(target, '0.1.0+abc')).resolves.toBeNull()
    reads.read.mockResolvedValueOnce({ state: 'present', raw: 'garbled' })
    await expect(readRemoteOrcadFunctionFingerprint(target, '0.1.0+abc')).resolves.toBeNull()
    reads.read.mockRejectedValueOnce(new Error('ssh dropped'))
    await expect(readRemoteOrcadFunctionFingerprint(target, '0.1.0+abc')).resolves.toBeNull()
  })
})
