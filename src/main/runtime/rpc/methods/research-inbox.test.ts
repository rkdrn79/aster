import '../unused-default-rpc-methods.test-fixture'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcDispatchStreamingOptions } from '../dispatcher-stream-options'
import { RpcDispatcher } from '../dispatcher'

// Why: dismissing hides something from the person, so it is theirs alone (docs/ASTER-MAC-OFF.md
// D7); reading the inbox is open to any caller that may read the records it is made of.

const attention = vi.hoisted(() => ({
  list: vi.fn(async () => ({ items: [], unreadable: [], at: '2026-12-15T02:00:00.000Z' })),
  dismiss: vi.fn(async () => ({ dismissed: true }))
}))

vi.mock('../../../research/attention/research-attention', () => ({
  researchAttention: () => attention
}))

const { RESEARCH_INBOX_METHODS } = await import('./research-inbox')

const PAIRED_PHONE: RpcDispatchStreamingOptions = {
  caller: { kind: 'paired-device', deviceId: 'phone-1' },
  callerScope: { kind: 'runtime-paired', grants: [], phoneAccess: true }
}
const DESKTOP: RpcDispatchStreamingOptions = { caller: { kind: 'desktop' } }
/** An agent's `aster` CLI on this server: the runtime socket names no client. */
const AGENT_CLI: RpcDispatchStreamingOptions = {}
const NAMELESS: RpcDispatchStreamingOptions = { clientKind: 'runtime' }

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked service never touches the runtime.
const runtime = { getRuntimeId: () => 'server-runtime' } as unknown as OrcaRuntimeService
const dispatcher = new RpcDispatcher({ runtime, methods: RESEARCH_INBOX_METHODS })

const call = (method: string, params: unknown, options: RpcDispatchStreamingOptions) =>
  dispatcher.dispatch({ id: method, authToken: 'token', method, params }, options)

beforeEach(() => {
  attention.list.mockClear()
  attention.dismiss.mockClear()
})

describe('researchInbox on the host', () => {
  it('lists for any caller, across the host or for one workspace', async () => {
    await expect(call('researchInbox.list', {}, AGENT_CLI)).resolves.toMatchObject({ ok: true })
    await expect(
      call('researchInbox.list', { worktree: 'id:repo-1::/work/lora' }, PAIRED_PHONE)
    ).resolves.toMatchObject({ ok: true, result: { items: [] } })
    expect(attention.list).toHaveBeenLastCalledWith(runtime, 'id:repo-1::/work/lora')
  })

  it('takes a dismiss only from the person', async () => {
    const params = { worktree: 'id:repo-1::/work/lora', id: 'memory:x:mem-1' }
    for (const caller of [AGENT_CLI, NAMELESS]) {
      await expect(call('researchInbox.dismiss', params, caller)).resolves.toMatchObject({
        ok: false,
        error: { message: expect.stringContaining('the person’s decision') }
      })
    }
    expect(attention.dismiss).not.toHaveBeenCalled()
    for (const caller of [PAIRED_PHONE, DESKTOP]) {
      await expect(call('researchInbox.dismiss', params, caller)).resolves.toMatchObject({
        ok: true,
        result: { dismissed: true }
      })
    }
    expect(attention.dismiss).toHaveBeenCalledTimes(2)
  })

  it('refuses a malformed binding before it reaches the service', async () => {
    const response = await call(
      'researchInbox.dismiss',
      { worktree: 'id:w', id: 'x', expectedHash: 'not-a-hash' },
      PAIRED_PHONE
    )
    expect(response).toMatchObject({ ok: false, error: { code: 'invalid_argument' } })
    expect(attention.dismiss).not.toHaveBeenCalled()
  })
})
