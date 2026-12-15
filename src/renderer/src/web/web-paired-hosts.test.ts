import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RuntimeRpcResponse } from '../../../shared/runtime-rpc-envelope'
import type { RuntimeHostStatusSnapshot } from '../../../shared/runtime-host-status'
import { installBrowserGlobals, writePairedServers } from './web-preload-api-test-harness'

type Script = (endpoint: string, method: string, params: unknown) => RuntimeRpcResponse<unknown>

const constructed: { endpoint: string; closed: boolean }[] = []
let script: Script = () => {
  throw new Error('no script')
}

function mockClient(): void {
  constructed.length = 0
  vi.doMock('./web-runtime-client', () => ({
    WebRuntimeClient: class {
      private readonly record: { endpoint: string; closed: boolean }
      statusOwner = undefined
      constructor(connection: { endpoint: string }) {
        this.record = { endpoint: connection.endpoint, closed: false }
        constructed.push(this.record)
      }
      call(method: string, params: unknown): Promise<RuntimeRpcResponse<unknown>> {
        try {
          return Promise.resolve(script(this.record.endpoint, method, params))
        } catch (error) {
          return Promise.reject(error)
        }
      }
      close(): void {
        this.record.closed = true
      }
    }
  }))
}

const ok = (result: unknown, runtimeId = 'rt'): RuntimeRpcResponse<unknown> => ({
  id: 'x',
  ok: true,
  result,
  _meta: { runtimeId }
})

describe('calling paired servers', () => {
  beforeEach(() => {
    vi.resetModules()
    mockClient()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock('./web-runtime-client')
  })

  it('reaches each server over its own connection', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    script = (endpoint) => ok({ from: endpoint })
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    const { callPairedHost } = await import('./web-paired-hosts')

    await expect(callPairedHost('vega', 'researchInbox.list')).resolves.toEqual({
      from: 'ws://vega.example:1234'
    })
    await expect(callPairedHost('beta', 'researchInbox.list')).resolves.toEqual({
      from: 'ws://beta.example:1234'
    })
    expect(constructed.map((entry) => entry.endpoint).sort()).toEqual([
      'ws://beta.example:1234',
      'ws://vega.example:1234'
    ])
  })

  it('lists the servers with the active one first and names where each is dialled', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    const { listPairedHosts } = await import('./web-paired-hosts')
    expect(listPairedHosts()).toEqual([
      { id: 'vega', name: 'Server vega', endpoint: 'vega.example:1234', active: true },
      { id: 'beta', name: 'Server beta', endpoint: 'beta.example:1234', active: false }
    ])
  })

  it('throws the server code when it refuses, so callers can tell an old server from a stale one', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    script = (_endpoint, method) =>
      method === 'old.method'
        ? {
            id: 'x',
            ok: false,
            error: { code: 'method_not_found', message: 'nope' },
            _meta: { runtimeId: 'rt' }
          }
        : {
            id: 'x',
            ok: false,
            error: { code: 'research_record_changed', message: 'changed' },
            _meta: { runtimeId: 'rt' }
          }
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    const { callPairedHost } = await import('./web-paired-hosts')
    const { isOldHostError } = await import('./web-research-decisions')

    const old = await callPairedHost('beta', 'old.method').catch((cause: unknown) => cause)
    expect(isOldHostError(old)).toBe(true)
    const stale = await callPairedHost('beta', 'researchProposals.decide').catch(
      (cause: unknown) => cause
    )
    expect(stale).toMatchObject({ code: 'research_record_changed' })
  })

  it('says a server is not connected when no answer comes, and keeps the others working', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    script = (endpoint) => {
      if (endpoint.includes('beta')) {
        throw new Error('Request timed out: researchInbox.list')
      }
      return ok({ items: [] })
    }
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    const { callPairedHost, isPairedHostUnreachable, PairedHostUnreachableError } =
      await import('./web-paired-hosts')

    const down = await callPairedHost('beta', 'researchInbox.list').catch((cause: unknown) => cause)
    expect(down).toBeInstanceOf(PairedHostUnreachableError)
    expect(isPairedHostUnreachable(down)).toBe(true)
    await expect(callPairedHost('vega', 'researchInbox.list')).resolves.toEqual({ items: [] })
  })

  it('refuses an id it does not know instead of falling back to the active server', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega')
    script = () => ok({})
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    const { callPairedHost } = await import('./web-paired-hosts')
    await expect(callPairedHost('other', 'status.get')).rejects.toThrow()
    expect(constructed).toHaveLength(0)
  })

  it('remembers the runtime id a server answered with, in its own record', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega', ['beta'])
    script = () => ok({}, 'runtime-beta')
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    const { callPairedHost } = await import('./web-paired-hosts')
    await callPairedHost('beta', 'researchInbox.list')
    const peers: { environments: { id: string; runtimeId: string | null }[] } = JSON.parse(
      globals.storage.getItem('orca.web.runtimeEnvironment.peers.v1') ?? '{}'
    )
    expect(peers.environments.find((entry) => entry.id === 'beta')?.runtimeId).toBe('runtime-beta')
    expect(
      JSON.parse(globals.storage.getItem('orca.web.runtimeEnvironment.v1') ?? '{}').runtimeId
    ).toBeNull()
  })

  it('gives a second server a name the first does not have', async () => {
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega')
    const { distinctHostName } = await import('./web-paired-hosts')
    expect(distinctHostName('Server vega', null)).toBe('Server vega 2')
    expect(distinctHostName('Server vega', 'vega')).toBe('Server vega')
    expect(distinctHostName('  ', null)).toBe('Aster Server')
  })
})

describe('what a status snapshot says about the link', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const snapshot = (patch: Partial<RuntimeHostStatusSnapshot>): RuntimeHostStatusSnapshot => ({
    environmentId: 'vega',
    pairingRevision: 1,
    sequence: 1,
    checkedAt: 1,
    status: null,
    verification: 'checking',
    transport: 'unknown',
    ...patch
  })

  it('maps verification and transport onto the four words the phone uses', async () => {
    installBrowserGlobals()
    const { pairedHostConnectionFromSnapshot: connection } = await import('./web-paired-hosts')
    expect(connection(null)).toBe('connecting')
    expect(connection(snapshot({}))).toBe('connecting')
    expect(connection(snapshot({ verification: 'verified', transport: 'ready' }))).toBe('connected')
    expect(connection(snapshot({ verification: 'unavailable', transport: 'disconnected' }))).toBe(
      'offline'
    )
    expect(connection(snapshot({ transport: 'disconnected' }))).toBe('offline')
    expect(connection(snapshot({ verification: 'blocked', blockedReason: 'access-revoked' }))).toBe(
      'revoked'
    )
    expect(connection(snapshot({ verification: 'blocked', blockedReason: 'incompatible' }))).toBe(
      'offline'
    )
  })
})

describe('adding a server from the link the desktop shows', () => {
  const offer = {
    v: 2 as const,
    endpoint: 'wss://relay.example/ws',
    deviceToken: 'token-beta',
    publicKeyB64: 'key-beta'
  }

  async function addWith(input: string) {
    const verified: string[] = []
    vi.doMock('./preload-api/web-runtime-pairing-verify', () => ({
      verifyPairingLink: ({ pairingCode }: { pairingCode: string }) => {
        verified.push(pairingCode)
        return Promise.resolve({ ok: false, kind: 'host-unreachable', message: 'stop here' })
      }
    }))
    installBrowserGlobals()
    const { addPairedHost } = await import('./web-paired-hosts')
    const result = await addPairedHost({ name: '', pairingCode: input })
    return { result, verified }
  }

  afterEach(() => {
    vi.doUnmock('./preload-api/web-runtime-pairing-verify')
  })

  it('takes a web client link, an aster:// link and a bare code alike', async () => {
    const { encodePairingOffer, parsePairingCode } = await import('../../../shared/pairing')
    const { withPairingFragment } = await import('../../../shared/hosted-web-client')
    // Why all three: the desktop shows the web client link; the others are what a paste may hold.
    const link = encodePairingOffer(offer)
    const bare = link.replace(/^.*code=/, '')
    for (const input of [
      bare,
      link,
      withPairingFragment('https://rkdrn79.github.io/aster-site/app/web-index.html', link)
    ]) {
      vi.resetModules()
      const { result, verified } = await addWith(input)
      expect(result, input.slice(0, 40)).toEqual({ ok: false, message: 'stop here' })
      expect(verified).toHaveLength(1)
      expect(parsePairingCode(verified[0])).toMatchObject({ endpoint: offer.endpoint })
    }
  })

  it('says it is not a pairing link, and asks the server nothing, for text that is not one', async () => {
    vi.resetModules()
    const { result, verified } = await addWith('hello there')
    expect(result).toMatchObject({ ok: false })
    expect(result.ok === false && result.message).toMatch(/not an Aster pairing link/)
    expect(verified).toEqual([])
  })
})

describe('a server just added is read at once', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock('./web-runtime-client')
    vi.doUnmock('./preload-api/web-runtime-pairing-verify')
  })

  it('keeps the connection the inbox opens when the list of servers changes', async () => {
    vi.resetModules()
    mockClient()
    script = () => ok({ items: [] })
    const offer = {
      v: 2 as const,
      endpoint: 'wss://beta.example/ws',
      deviceToken: 'token-beta',
      publicKeyB64: 'key-beta'
    }
    vi.doMock('./preload-api/web-runtime-pairing-verify', () => ({
      verifyPairingLink: () =>
        Promise.resolve({
          ok: true,
          offer,
          runtimeStatus: { runtimeId: 'rt-beta', deviceScope: 'runtime' },
          usesSshTunnel: false
        })
    }))
    const globals = installBrowserGlobals()
    writePairedServers(globals.storage, 'vega')
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    const { addPairedHost, callPairedHost, listPairedHosts, subscribePairedHostList } =
      await import('./web-paired-hosts')
    const { encodePairingOffer } = await import('../../../shared/pairing')

    // What the inbox does when the list of servers changes: read the new one now.
    const reads: Promise<unknown>[] = []
    subscribePairedHostList(() => {
      for (const host of listPairedHosts().filter((entry) => !entry.active)) {
        reads.push(callPairedHost(host.id, 'researchInbox.list', {}))
      }
    })
    const added = await addPairedHost({ name: 'Beta', pairingCode: encodePairingOffer(offer) })
    expect(added).toMatchObject({ ok: true })
    await expect(Promise.all(reads)).resolves.toEqual([{ items: [] }])
    const mine = constructed.filter((entry) => entry.endpoint === 'wss://beta.example/ws')
    // The connection that read stays open; adding must not close it behind the read.
    expect(mine.length).toBeGreaterThan(0)
    expect(mine.at(-1)?.closed).toBe(false)
  })
})
