import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RuntimeRpcCallError } from '@/runtime/runtime-rpc-result'
import { listResearchWorkspaceWatches, researchRecords } from './research-host-record-routes'
import {
  isResearchHostOffline,
  researchRecordsPollMs,
  researchRecordsReachable,
  researchRecordsSlug
} from './research-host-records'
import { testExperiment, testWatch } from './chat-cards/research-chat-card.test-support'

const runtime = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: runtime.call }))

const LOCAL = { hostId: 'local', workspaceId: 'wt-1' }
const SERVER = { hostId: 'runtime:env-1', workspaceId: 'wt-1' }
const ipcList = vi.fn()

function failure(code: string): RuntimeRpcCallError {
  return new RuntimeRpcCallError({ id: 'm', ok: false, error: { code, message: code } })
}

beforeEach(() => {
  vi.clearAllMocks()
  Reflect.set(globalThis, 'window', { api: { researchMemory: { list: ipcList } } })
})

describe('research record routing by host', () => {
  it('keeps a project on this computer on the desktop’s IPC, unchanged', async () => {
    ipcList.mockResolvedValue({ records: [] })
    await researchRecords.memory.list(LOCAL, { workspacePath: '/proj', view: 'all' })
    expect(ipcList).toHaveBeenCalledWith({ workspacePath: '/proj', view: 'all' })
    expect(runtime.call).not.toHaveBeenCalled()
  })

  it('asks a server project’s own runtime, naming the workspace by selector', async () => {
    runtime.call.mockResolvedValue({ records: [] })
    await researchRecords.memory.list(SERVER, { workspacePath: '/home/me/lora', view: 'all' })
    expect(runtime.call).toHaveBeenCalledWith(
      { kind: 'environment', environmentId: 'env-1' },
      'researchMemory.list',
      { view: 'all', worktree: 'id:wt-1' }
    )
    expect(ipcList).not.toHaveBeenCalled()
  })

  it('goes to the paired host from the web client, whose window has no IPC bridges', async () => {
    // Why a bridge that answers: the web client's window.api answers unknown calls with defaults.
    Reflect.set(globalThis, 'window', {
      __ORCA_WEB_CLIENT__: true,
      api: { researchMemory: { list: ipcList } }
    })
    runtime.call.mockResolvedValue({ records: [] })
    await researchRecords.memory.list(LOCAL, { workspacePath: '/proj' })
    expect(runtime.call).toHaveBeenCalledWith({ kind: 'local' }, 'researchMemory.list', {
      worktree: 'id:wt-1'
    })
    expect(ipcList).not.toHaveBeenCalled()
  })

  it('says "server not connected" when the server never saw the call', async () => {
    for (const code of ['remote_runtime_unavailable', 'runtime_manually_disconnected']) {
      runtime.call.mockRejectedValueOnce(failure(code))
      const read = researchRecords.memory.list(SERVER, { workspacePath: '/x' })
      await expect(read).rejects.toThrow('Server not connected')
      await read.catch((cause: unknown) => expect(isResearchHostOffline(cause)).toBe(true))
    }
    // A host with no Aster runtime is never dialed.
    const sshOnly = researchRecords.memory.list(
      { hostId: 'ssh:box', workspaceId: 'wt-1' },
      { workspacePath: '/x' }
    )
    await expect(sshOnly).rejects.toThrow('Server not connected')
    expect(runtime.call).toHaveBeenCalledTimes(2)
  })

  it('tells the person to update a server that predates a method', async () => {
    runtime.call.mockRejectedValue(failure('method_not_found'))
    await expect(researchRecords.claims.audit(SERVER, { workspacePath: '/x' })).rejects.toThrow(
      /older Aster/
    )
  })

  it('fails one Experiment’s proposals the way the IPC does when the server cannot read it', async () => {
    runtime.call.mockResolvedValue({
      proposals: [],
      unreadable: [{ experiment: 'seeds', reason: 'Not a path under .aster/' }]
    })
    await expect(
      researchRecords.proposals.list(SERVER, {
        workspacePath: '/x',
        experiment: 'seeds',
        state: 'pending'
      })
    ).rejects.toThrow('Not a path under .aster/')
  })

  it('keeps a server’s watches to the workspace the chat is in', async () => {
    runtime.call.mockResolvedValue({
      watches: [
        testWatch('failed', { projectPath: '/home/me/lora/sub' }),
        testWatch('failed', { id: 'w-2', projectPath: '/home/me/lorax' })
      ]
    })
    const watches = await listResearchWorkspaceWatches(SERVER, {
      workspacePath: '/home/me/lora',
      all: true
    })
    expect(watches.map((watch) => watch.id)).toEqual(['w-abc123'])
    expect(runtime.call.mock.calls[0]?.[1]).toBe('researchRun.watchList')
  })

  it('polls a server no faster than 30 s, and never faster than this computer', () => {
    expect(researchRecordsPollMs('local', 10_000)).toBe(10_000)
    expect(researchRecordsPollMs('runtime:env-1', 10_000)).toBe(30_000)
    expect(researchRecordsPollMs('runtime:env-1', 45_000)).toBe(45_000)
  })

  it('reads records of this computer and of servers with a runtime, not of bare SSH hosts', () => {
    expect(researchRecordsReachable('local')).toBe(true)
    expect(researchRecordsReachable('runtime:env-1')).toBe(true)
    expect(researchRecordsReachable('ssh:box')).toBe(false)
    expect(researchRecordsSlug(testExperiment({ hostId: 'runtime:env-1' }))).toBe('lora-r16')
    expect(researchRecordsSlug(testExperiment({ hostId: 'ssh:box' }))).toBeNull()
    expect(researchRecordsSlug(testExperiment({ catalogSlug: '$(id)' }))).toBeNull()
  })
})
