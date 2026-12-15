import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  installBrowserGlobals,
  storedEnvironmentRecord,
  writePairedServers,
  type MemoryStorage
} from './web-preload-api-test-harness'

const PEERS_KEY = 'orca.web.runtimeEnvironment.peers.v1'
const ACTIVE_KEY = 'orca.web.runtimeEnvironment.v1'

function storedIds(storage: MemoryStorage): { active: string | null; peers: string[] } {
  const active = storage.getItem(ACTIVE_KEY)
  const peers = storage.getItem(PEERS_KEY)
  const activeRecord: { id: string } | null = active ? JSON.parse(active) : null
  const peerRecords: { environments: { id: string }[] } | null = peers ? JSON.parse(peers) : null
  return {
    active: activeRecord ? activeRecord.id : null,
    peers: peerRecords ? peerRecords.environments.map((e) => e.id) : []
  }
}

const asEnvironment = storedEnvironmentRecord

describe('paired servers beside the active one', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lists the active server first, then the others', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta', 'gamma'])
    const peers = await import('./web-runtime-peer-environments')
    expect(peers.readAllStoredWebRuntimeEnvironments().map((e) => e.id)).toEqual([
      'vega',
      'beta',
      'gamma'
    ])
  })

  it('adds a second server without dropping the first, keeping the active one active', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega')
    const peers = await import('./web-runtime-peer-environments')
    const result = peers.addStoredWebRuntimeEnvironment(asEnvironment('beta'), { activate: false })
    expect(result.active).toBe(false)
    expect(storedIds(globals.storage)).toEqual({ active: 'vega', peers: ['beta'] })
  })

  it('moves the old active server to the others when a new one is made active', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega')
    const peers = await import('./web-runtime-peer-environments')
    peers.addStoredWebRuntimeEnvironment(asEnvironment('beta'))
    expect(storedIds(globals.storage)).toEqual({ active: 'beta', peers: ['vega'] })
  })

  it('makes the first server active on an empty phone even when asked not to', async () => {
    const globals = installBrowserGlobals()
    const peers = await import('./web-runtime-peer-environments')
    const result = peers.addStoredWebRuntimeEnvironment(asEnvironment('vega'), { activate: false })
    expect(result.active).toBe(true)
    expect(storedIds(globals.storage)).toEqual({ active: 'vega', peers: [] })
  })

  it('re-pairs the active server in place, which counts as an active change', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    const peers = await import('./web-runtime-peer-environments')
    const result = peers.addStoredWebRuntimeEnvironment(
      asEnvironment('vega', { name: 'VEGA again', pairingRevision: 5 }),
      { activate: false }
    )
    expect(result.active).toBe(true)
    expect(storedIds(globals.storage)).toEqual({ active: 'vega', peers: ['beta'] })
    expect(peers.readStoredWebRuntimeEnvironmentById('vega')?.name).toBe('VEGA again')
  })

  it('re-pairs a non-active server in place and leaves the active one alone', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    const peers = await import('./web-runtime-peer-environments')
    const result = peers.addStoredWebRuntimeEnvironment(
      asEnvironment('beta', { name: 'Beta A100', pairingRevision: 9 }),
      { activate: false }
    )
    expect(result.active).toBe(false)
    expect(storedIds(globals.storage)).toEqual({ active: 'vega', peers: ['beta'] })
    expect(peers.readStoredWebRuntimeEnvironmentById('beta')?.name).toBe('Beta A100')
  })

  it('swaps the active server with a chosen one', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    const peers = await import('./web-runtime-peer-environments')
    expect(peers.activateStoredWebRuntimeEnvironment('beta')?.id).toBe('beta')
    expect(storedIds(globals.storage)).toEqual({ active: 'beta', peers: ['vega'] })
    expect(peers.activateStoredWebRuntimeEnvironment('nobody')).toBeNull()
  })

  it('promotes the next server when the active one is forgotten, and clears when none is left', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    const peers = await import('./web-runtime-peer-environments')
    expect(peers.removeStoredWebRuntimeEnvironment('vega')?.id).toBe('beta')
    expect(storedIds(globals.storage)).toEqual({ active: 'beta', peers: [] })
    expect(peers.removeStoredWebRuntimeEnvironment('beta')).toBeNull()
    expect(storedIds(globals.storage)).toEqual({ active: null, peers: [] })
  })

  it('forgets a non-active server without touching the active one', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta', 'gamma'])
    const peers = await import('./web-runtime-peer-environments')
    expect(peers.removeStoredWebRuntimeEnvironment('beta')?.id).toBe('vega')
    expect(storedIds(globals.storage)).toEqual({ active: 'vega', peers: ['gamma'] })
  })

  it('takes over from the next server at boot when the active record is gone', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    globals.storage.removeItem(ACTIVE_KEY)
    const peers = await import('./web-runtime-peer-environments')
    expect(peers.ensureActiveWebRuntimeEnvironment()?.id).toBe('beta')
    expect(storedIds(globals.storage)).toEqual({ active: 'beta', peers: [] })
  })

  it('finds the paired server a new link names again by its host key', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    const peers = await import('./web-runtime-peer-environments')
    expect(peers.findStoredWebRuntimeEnvironmentForOffer({ publicKeyB64: 'key-beta' })?.id).toBe(
      'beta'
    )
    expect(peers.findStoredWebRuntimeEnvironmentForOffer({ publicKeyB64: 'key-new' })).toBeNull()
  })

  it('keeps a session-only server out of storage', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega')
    const peers = await import('./web-runtime-peer-environments')
    peers.addStoredWebRuntimeEnvironment(asEnvironment('beta', { sessionOnly: true }), {
      activate: false
    })
    expect(globals.storage.getItem(PEERS_KEY)).toBeNull()
    expect(peers.readStoredWebPeerEnvironments().map((e) => e.id)).toEqual(['beta'])
  })

  it('does not let a stale tab roll back a newer pairing of a non-active server', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega')
    const peers = await import('./web-runtime-peer-environments')
    peers.addStoredWebRuntimeEnvironment(asEnvironment('beta', { pairingRevision: 20 }), {
      activate: false
    })
    expect(
      peers.updateStoredWebPeerEnvironment(asEnvironment('beta', { pairingRevision: 10 }))
    ).toBe(false)
    expect(peers.readStoredWebRuntimeEnvironmentById('beta')?.pairingRevision).toBe(20)
  })

  it('tells listeners when the paired servers change', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega')
    const peers = await import('./web-runtime-peer-environments')
    const listener = vi.fn()
    peers.onStoredWebRuntimeEnvironmentsChanged(listener)
    peers.addStoredWebRuntimeEnvironment(asEnvironment('beta'), { activate: false })
    peers.activateStoredWebRuntimeEnvironment('beta')
    peers.removeStoredWebRuntimeEnvironment('vega')
    expect(listener).toHaveBeenCalledTimes(3)
  })
})
