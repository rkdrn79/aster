import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RpcContext } from '../../runtime/rpc/core'
import {
  getDesktopBrowserBridgeRegistry,
  setDesktopBrowserBridgeHostEnabled
} from '../../runtime/desktop-browser-bridge/desktop-browser-bridge-registry'
import type { DesktopBrowserBridgeEvent } from '../../../shared/desktop-browser-bridge-protocol'
import { routeResearchRemoteRpc } from './research-remote-run-route'

vi.mock('./research-remote-run-service', () => ({
  planResearchRemoteRun: vi.fn(),
  launchResearchRemoteRun: vi.fn(),
  cancelResearchRemoteRun: vi.fn(),
  readResearchGpuAllServers: vi.fn()
}))

const suggestion = vi.hoisted(() => ({ relayOn: false }))
vi.mock('../mirror/research-mirror-service', () => ({
  researchMirrorHomeDeps: () => ({}),
  syncResearchMirrorRuns: vi.fn(),
  mirrorRegistrationSuggestion: async (
    request: { server: string; project: string },
    need: 'no-desktop' | 'optional'
  ) =>
    suggestion.relayOn
      ? {
          schema: 'aster_mirror_request/v1',
          digest: '0123456789abcdef',
          server: request.server,
          home: null,
          project: { name: 'paper', homePath: request.project },
          base: null,
          datasets: {},
          env: {},
          need
        }
      : null
}))
vi.mock('../mirror/research-mirror-route', () => ({
  NOT_MIRRORED: Symbol.for('test-not-mirrored'),
  routeThroughMirror: async () => Symbol.for('test-not-mirrored')
}))

afterEach(() => {
  setDesktopBrowserBridgeHostEnabled(false)
  suggestion.relayOn = false
})

const FULL_REQUEST = {
  server: 'Beta',
  project: '/home/me/paper',
  experiment: 'lora',
  name: 'seed 1',
  runId: 'run-1',
  argv: ['python', 'train.py'],
  cwd: '',
  gpus: 1,
  timeLimit: '1:00:00',
  data: [],
  commit: 'abcdef1234',
  dirty: false,
  repoRoot: '/home/me/paper',
  projectSubdir: '',
  execArgs: []
}

function server() {
  const runtime = { getRuntimeId: () => `rt-${Math.random()}` }
  const registry = getDesktopBrowserBridgeRegistry(runtime)
  const context = (kind: 'local-cli' | 'paired-device' = 'local-cli'): RpcContext =>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the route reads only the runtime and the caller, which are stubbed here.
    ({
      runtime,
      caller: kind === 'local-cli' ? { kind } : { kind, deviceId: 'phone' }
    }) as unknown as RpcContext
  return { registry, context }
}

describe('where a placement request is answered on a server', () => {
  it('only a terminal on the server may place a Run, never a paired client', async () => {
    const { context } = server()
    setDesktopBrowserBridgeHostEnabled(true)
    await expect(
      routeResearchRemoteRpc(context('paired-device'), 'researchRemote.plan', {})
    ).rejects.toThrow(/done from a terminal on the server/)
  })

  it('says plainly there is no desktop when the bridge is off or nothing is attached', async () => {
    const { context } = server()
    await expect(routeResearchRemoteRpc(context(), 'researchRemote.plan', {})).rejects.toThrow(
      /goes through your Aster desktop, and none is attached/
    )
    setDesktopBrowserBridgeHostEnabled(true)
    await expect(routeResearchRemoteRpc(context(), 'researchRemote.launch', {})).rejects.toThrow(
      /Until then, run it here with run exec/
    )
    await expect(routeResearchRemoteRpc(context(), 'researchGpu.statusAll', {})).rejects.toThrow(
      /none is attached/
    )
  })

  it('hands the request to the attached desktop and returns what it answers', async () => {
    const { registry, context } = server()
    setDesktopBrowserBridgeHostEnabled(true)
    const events: DesktopBrowserBridgeEvent[] = []
    const handle = registry.attach({
      connectionId: 'c',
      pairedDeviceId: 'd',
      acceptsResearch: true,
      emit: (event) => events.push(event)
    })
    const pending = routeResearchRemoteRpc(context(), 'researchRemote.plan', {
      server: 'Beta',
      project: '/home/me/paper'
    })
    await vi.waitFor(() => expect(events).toHaveLength(1))
    const sent = events[0]
    expect(sent).toMatchObject({
      type: 'request',
      method: 'researchRemote.plan',
      params: { server: 'Beta', project: '/home/me/paper' }
    })
    // A plan gets minutes, not the browser's one minute: it reads servers and runs a preflight.
    expect(sent.type === 'request' ? sent.timeoutMs : 0).toBeGreaterThan(5 * 60_000)
    registry.settle(
      { connectionId: 'c', pairedDeviceId: 'd' },
      {
        attachmentId: handle.attachmentId,
        requestId: sent.type === 'request' ? sent.requestId : '',
        ok: true,
        result: { plan: null, refusals: ['Beta is not in hosts.json'] }
      }
    )
    await expect(pending).resolves.toEqual({ plan: null, refusals: ['Beta is not in hosts.json'] })
  })

  it('passes the desktop’s refusal through as the reason', async () => {
    const { registry, context } = server()
    setDesktopBrowserBridgeHostEnabled(true)
    const events: DesktopBrowserBridgeEvent[] = []
    const handle = registry.attach({
      connectionId: 'c',
      pairedDeviceId: 'd',
      acceptsResearch: true,
      emit: (event) => events.push(event)
    })
    const pending = routeResearchRemoteRpc(context(), 'researchRemote.launch', {})
    await vi.waitFor(() => expect(events).toHaveLength(1))
    const sent = events[0]
    registry.settle(
      { connectionId: 'c', pairedDeviceId: 'd' },
      {
        attachmentId: handle.attachmentId,
        requestId: sent.type === 'request' ? sent.requestId : '',
        ok: false,
        error: { code: 'research_refused', message: 'import torch fails on Beta' }
      }
    )
    await expect(pending).rejects.toThrow('import torch fails on Beta')
  })

  it('with this server’s relay on and no desktop, asks for a mirror instead of failing', async () => {
    const { context } = server()
    suggestion.relayOn = true
    const planned = await routeResearchRemoteRpc(context(), 'researchRemote.plan', FULL_REQUEST)
    expect(planned).toMatchObject({
      plan: null,
      route: 'relay',
      registration: { server: 'Beta', need: 'no-desktop' }
    })
    expect(planned.refusals[0]).toMatch(/no registered mirror/)
  })

  it('without a relay, the desktop route is the fallback and no mirror is offered', async () => {
    const { registry, context } = server()
    setDesktopBrowserBridgeHostEnabled(true)
    const events: DesktopBrowserBridgeEvent[] = []
    const handle = registry.attach({
      connectionId: 'c',
      pairedDeviceId: 'd',
      acceptsResearch: true,
      emit: (event) => events.push(event)
    })
    const pending = routeResearchRemoteRpc(context(), 'researchRemote.plan', FULL_REQUEST)
    await vi.waitFor(() => expect(events).toHaveLength(1))
    const sent = events[0]
    registry.settle(
      { connectionId: 'c', pairedDeviceId: 'd' },
      {
        attachmentId: handle.attachmentId,
        requestId: sent.type === 'request' ? sent.requestId : '',
        ok: true,
        result: { plan: null, refusals: [] }
      }
    )
    await expect(pending).resolves.toEqual({ plan: null, refusals: [] })
  })

  it('with the relay on and a desktop attached, the desktop carries it and a mirror is offered', async () => {
    const { registry, context } = server()
    setDesktopBrowserBridgeHostEnabled(true)
    suggestion.relayOn = true
    const events: DesktopBrowserBridgeEvent[] = []
    const handle = registry.attach({
      connectionId: 'c',
      pairedDeviceId: 'd',
      acceptsResearch: true,
      emit: (event) => events.push(event)
    })
    const pending = routeResearchRemoteRpc(context(), 'researchRemote.plan', FULL_REQUEST)
    await vi.waitFor(() => expect(events).toHaveLength(1))
    const sent = events[0]
    registry.settle(
      { connectionId: 'c', pairedDeviceId: 'd' },
      {
        attachmentId: handle.attachmentId,
        requestId: sent.type === 'request' ? sent.requestId : '',
        ok: true,
        result: { plan: null, refusals: [] }
      }
    )
    await expect(pending).resolves.toMatchObject({
      route: 'desktop',
      registration: { need: 'optional' }
    })
  })
})
