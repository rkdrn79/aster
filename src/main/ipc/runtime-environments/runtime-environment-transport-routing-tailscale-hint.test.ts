import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateKeyPair, publicKeyToBase64 } from '../../../shared/e2ee-crypto'
import { encodePairingOffer, type PairingOffer } from '../../../shared/pairing'
import { addEnvironmentFromPairingCode } from '../../../shared/runtime-environment-store'
import {
  callRuntimeEnvironment,
  subscribeRuntimeEnvironment
} from './runtime-environment-transport-routing'
import { getRuntimeEnvironmentStatus } from './runtime-environment-status-probe'
import { resetSharedControlSupport } from './runtime-environment-shared-control-support'

// Why: prove the wiring, not just the helper — an unreachable endpoint exercises
// the real WebSocket failure → reject → hint join points the settings probe
// (returned ok:false) and in-use calls (thrown) actually use. A loopback endpoint
// is what an SSH tunnel listens on, so it earns the SSH hint, not Tailscale.

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

let userDataPath: string

function seedEnvironment(name: string, endpoint: string): string {
  // A valid Curve25519 public key lets the client reach the socket-connect step
  // (and fail there) instead of bailing out early on key parsing.
  const keyPair = generateKeyPair()
  const offer: PairingOffer = {
    v: 2,
    endpoint,
    deviceToken: 'a'.repeat(48),
    publicKeyB64: publicKeyToBase64(keyPair.publicKey)
  }
  const environment = addEnvironmentFromPairingCode(userDataPath, {
    name,
    pairingCode: encodePairingOffer(offer)
  })
  return environment.id
}

beforeEach(() => {
  userDataPath = mkdtempSync(join(tmpdir(), 'orca-tailscale-hint-'))
})

afterEach(() => {
  resetSharedControlSupport()
  rmSync(userDataPath, { recursive: true, force: true })
})

describe('Tailscale hint on remote runtime connection failure', () => {
  it('points the settings status probe for a loopback endpoint at the SSH connection', async () => {
    const id = seedEnvironment('tunnel-host', 'ws://127.0.0.1:9')
    const response = await getRuntimeEnvironmentStatus(userDataPath, id, 1000)
    expect(response.ok).toBe(false)
    if (response.ok === false) {
      expect(response.error.message).toContain('The SSH connection to tunnel-host dropped')
      expect(response.error.message).not.toContain('Tailscale')
    }
  })

  it('gives tailnet-specific guidance on the status probe for a Tailscale endpoint', async () => {
    const id = seedEnvironment('ts-host', 'ws://100.64.0.1:9')
    const response = await getRuntimeEnvironmentStatus(userDataPath, id, 800)
    expect(response.ok).toBe(false)
    if (response.ok === false) {
      expect(response.error.message).toContain('Funnel reverted to tailnet-only')
      expect(response.error.message).not.toContain('https://tailscale.com/download')
    }
  })

  it('augments the thrown error for in-use calls (the toast path)', async () => {
    const id = seedEnvironment('tunnel-host', 'ws://127.0.0.1:9')
    await expect(callRuntimeEnvironment(userDataPath, id, 'files.read', {}, 1000)).rejects.toThrow(
      /The SSH connection to tunnel-host dropped/
    )
  })

  it('augments a subscription that fails to connect initially', async () => {
    const id = seedEnvironment('tunnel-host', 'ws://127.0.0.1:9')
    await expect(
      subscribeRuntimeEnvironment(userDataPath, id, 'files.watch', {}, 1000, {
        onEvent: () => {},
        onClose: () => {}
      })
    ).rejects.toThrow(/The SSH connection to tunnel-host dropped/)
  })
})
