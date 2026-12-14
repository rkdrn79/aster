import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ResearchMirrorTerms } from '../../../shared/research/research-mirror'
import { DeviceRegistry } from '../../runtime/device-registry'
import { callerScopeOf } from '../../runtime/device-principal'
import {
  admitResearchMirror,
  adoptResearchMirror,
  listResearchMirrors,
  revokeResearchMirror,
  type ResearchMirrorAdminDeps
} from './research-mirror-admin'
import { isOnSameRelay, type ResearchMirrorPeerAccess } from './research-mirror-peer-access'
import { createResearchMirrorStore } from './research-mirror-store'

const RELAY = 'wss://relay.example.workers.dev/ws?key=mine'
const B_ENDPOINT = `${RELAY}&serverId=srv_bbbbbbbbbbbb&role=client&v=2`
const DESKTOP = { kind: 'desktop' } as const
const folders: string[] = []
afterEach(() => {
  folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true }))
})

function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'aster-mirror-admin-')))
  folders.push(root)
  const revoked: string[] = []
  const access: ResearchMirrorPeerAccess = {
    relayUrl: () => RELAY,
    mintMirrorPeer: () => ({
      deviceId: 'peer-1',
      connection: { endpoint: B_ENDPOINT, hostPublicKeyB64: 'pk', deviceToken: 'tok' }
    }),
    revokeMirrorPeer: (deviceId) => {
      revoked.push(deviceId)
      return true
    }
  }
  const deps: ResearchMirrorAdminDeps = {
    store: createResearchMirrorStore(() => join(root, 'research-mirrors.json')),
    access,
    now: () => new Date('2026-12-14T10:00:00Z')
  }
  const terms: ResearchMirrorTerms = {
    project: { name: 'paper', homePath: '/home/me/paper' },
    home: { label: 'A' },
    target: { label: 'B' },
    base: join(root, 'scratch'),
    datasets: {},
    env: {},
    maxGpus: null,
    maxHours: null
  }
  return { root, deps, terms, revoked, access }
}

describe('registering a mirror is the person’s decision', () => {
  it('refuses this server’s own CLI, where agents run, for admit, adopt and revoke', async () => {
    const { deps, terms } = world()
    const agent = { kind: 'local-cli' } as const
    await expect(
      admitResearchMirror(deps, { id: 'mir_abcdefghijkl', terms }, agent)
    ).rejects.toThrow(/person’s decision/)
    await expect(revokeResearchMirror(deps, { id: 'mir_abcdefghijkl' }, agent)).rejects.toThrow(
      /person’s decision/
    )
    await expect(
      revokeResearchMirror(deps, { id: 'mir_abcdefghijkl' }, undefined)
    ).rejects.toThrow()
  })

  it('admits on the target with a fresh credential and lists it without secrets', async () => {
    const { deps, terms } = world()
    const admitted = await admitResearchMirror(deps, { id: 'mir_abcdefghijkl', terms }, DESKTOP)
    expect(admitted.connection.deviceToken).toBe('tok')
    const listed = await listResearchMirrors(deps)
    expect(listed.relayHost).toBe('relay.example.workers.dev')
    expect(JSON.stringify(listed)).not.toContain('tok')
    expect(listed.mirrors).toEqual([
      expect.objectContaining({ role: 'target', id: 'mir_abcdefghijkl' })
    ])
    await expect(
      admitResearchMirror(deps, { id: 'mir_abcdefghijkl', terms }, DESKTOP)
    ).rejects.toThrow(/already registered/)
  })

  it('needs the target’s relay on', async () => {
    const { deps, terms } = world()
    await expect(
      admitResearchMirror(
        { ...deps, access: { ...deps.access!, relayUrl: () => null } },
        { id: 'mir_abcdefghijkl', terms },
        DESKTOP
      )
    ).rejects.toThrow(/Turn on phone access/)
  })

  it('adopts on the home server only through the same relay', async () => {
    const { deps, terms } = world()
    const mirror = { ...terms, id: 'mir_abcdefghijkl', createdAt: '2026-12-14T10:00:00.000Z' }
    const foreign = {
      endpoint: 'wss://someone-else.workers.dev/ws?key=theirs&serverId=srv_x&role=client&v=2',
      hostPublicKeyB64: 'pk',
      deviceToken: 'tok'
    }
    await expect(
      adoptResearchMirror(deps, { mirror, connection: foreign }, DESKTOP)
    ).rejects.toThrow(/different relay/)
    await expect(
      adoptResearchMirror(
        deps,
        {
          mirror,
          connection: { ...foreign, endpoint: `${RELAY.replace('mine', 'other')}&role=client` }
        },
        DESKTOP
      )
    ).rejects.toThrow(/different relay/)
    const adopted = await adoptResearchMirror(
      deps,
      { mirror, connection: { endpoint: B_ENDPOINT, hostPublicKeyB64: 'pk', deviceToken: 'tok' } },
      DESKTOP
    )
    expect(adopted.mirror.role).toBe('home')
  })

  it('revoking on the target forgets the mirror and revokes its credential at once', async () => {
    const { deps, terms, revoked } = world()
    await admitResearchMirror(deps, { id: 'mir_abcdefghijkl', terms }, DESKTOP)
    expect(await revokeResearchMirror(deps, { id: 'mir_abcdefghijkl' }, DESKTOP)).toEqual({
      revoked: true
    })
    expect(revoked).toEqual(['peer-1'])
    expect((await listResearchMirrors(deps)).mirrors).toEqual([])
  })

  it('a corrupt registry refuses every mirror instead of reading as empty', async () => {
    const { root, deps } = world()
    const { writeFileSync } = await import('node:fs')
    writeFileSync(join(root, 'research-mirrors.json'), '{"schemaVersion":2,"mirrors":[]}')
    await expect(listResearchMirrors(deps)).rejects.toThrow(/invalid or from a newer Aster/)
  })
})

describe('the relay check', () => {
  it('matches scheme, host, path and key, and only client sockets', () => {
    expect(isOnSameRelay(B_ENDPOINT, RELAY)).toBe(true)
    expect(isOnSameRelay(B_ENDPOINT.replace('key=mine', 'key=x'), RELAY)).toBe(false)
    expect(isOnSameRelay(B_ENDPOINT.replace('wss:', 'ws:'), RELAY)).toBe(false)
    expect(isOnSameRelay(B_ENDPOINT.replace('role=client', 'role=server'), RELAY)).toBe(false)
    expect(isOnSameRelay(B_ENDPOINT, null)).toBe(false)
    expect(isOnSameRelay('not a url', RELAY)).toBe(false)
  })
})

describe('a mirror credential in the device registry', () => {
  it('keeps its origin across reloads and survives a pairing rotation before first use', () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'aster-mirror-devices-')))
    folders.push(root)
    const registry = new DeviceRegistry(root)
    const peer = registry.addDevice('Mirror from A', 'runtime', 'network', [], 'mirror-peer')
    registry.rotatePendingDevice('CLI', 'runtime', 'network', [], undefined)
    const reloaded = new DeviceRegistry(root)
    const row = reloaded.validateToken(peer.token)
    expect(row?.pairingOrigin).toBe('mirror-peer')
    expect(row && callerScopeOf(row)).toEqual({ kind: 'mirror-peer' })
  })
})
