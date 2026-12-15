// Why: agents on a server post loop-guard and escalation notices to that server's own hook server.
// orcad had no listener, so every such notice was dropped (docs/ASTER-MAC-OFF.md item 7).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AGENT_HOOK_NOTICE_PATHNAME } from '../../shared/agent-hook-notice'

// Why throw: orcad's bundle must never reach Electron (build-orcad.mjs refuses it), so the delivery
// module it installs must load without it.
vi.mock('electron', () => {
  throw new Error('orcad must not import electron')
})

const { agentHookServer } = await import('../agent-hooks/server')
const { installAgentHookNoticeDelivery } = await import('../agent-hooks/agent-hook-notice-delivery')
const { onResearchAttention } = await import('../research/attention/research-attention-signals')

async function postNotice(body: Record<string, string>): Promise<number> {
  const env = agentHookServer.buildPtyEnv()
  const response = await fetch(
    `http://127.0.0.1:${env.ORCA_AGENT_HOOK_PORT}${AGENT_HOOK_NOTICE_PATHNAME}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-orca-agent-hook-token': env.ORCA_AGENT_HOOK_TOKEN
      },
      body: JSON.stringify(body)
    }
  )
  return response.status
}

describe('orcad hook notices', () => {
  afterEach(() => {
    agentHookServer.stop()
  })

  it('reaches the server runtime’s notification lane and inbox, in English, without Electron', async () => {
    await agentHookServer.start({ env: 'production' })
    const dispatchPluginNotification = vi.fn(
      async (_input: { pluginId: string; title: string; body?: string }) => ({ delivered: true })
    )
    const signals: unknown[] = []
    const stop = onResearchAttention((signal) => signals.push(signal))
    installAgentHookNoticeDelivery(() => ({ dispatchPluginNotification }))
    const status = await postNotice({
      kind: 'rule-escalation',
      title: 'English title from the hook',
      body: 'Rule x refused `python train.py` 3 times in this session.',
      paneKey: 'tab-1:pane-1',
      agentSessionId: '',
      worktreeId: 'repo-1::/work/lora'
    })
    stop()
    expect(status).toBe(204)
    await vi.waitFor(() => expect(dispatchPluginNotification).toHaveBeenCalledOnce())
    expect(dispatchPluginNotification).toHaveBeenCalledWith({
      pluginId: 'Aster',
      title: 'An agent keeps hitting a blocked step',
      body: 'Rule x refused `python train.py` 3 times in this session. It was told to stop retrying and ask you how to proceed.',
      research: { kind: 'escalation', project: null, worktreeId: 'repo-1::/work/lora' }
    })
    // The server's inbox keeps it as an escalation, with no command or path in its title.
    expect(signals).toEqual([
      expect.objectContaining({
        kind: 'escalation',
        worktreeId: 'repo-1::/work/lora',
        title: 'An agent keeps hitting a blocked step',
        ref: expect.objectContaining({ rule: 'rule-escalation', paneKey: 'tab-1:pane-1' })
      })
    ])
  })

  it('answers a notice that arrives before the runtime exists', async () => {
    await agentHookServer.start({ env: 'production' })
    installAgentHookNoticeDelivery(() => null)
    const notice = {
      kind: 'loop-guard',
      title: 't',
      body: 'Bash `ls /missing` failed 4 times in a row.',
      paneKey: '',
      agentSessionId: '',
      worktreeId: ''
    }
    expect(await postNotice(notice)).toBe(204)
  })

  // Booting orcad here would need its whole runtime; the wiring is pinned by the startup's text.
  it('orcad installs the listener with its own runtime when its RPC server starts', () => {
    const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8')
    expect(read('orcad-entry.ts')).toContain('await startOrcadRpcServer({')
    expect(read('orcad-rpc-server.ts')).toContain('startOrcadPhoneNotify({')
    const notify = read('orcad-phone-notify.ts')
    expect(notify).toContain('installAgentHookNoticeDelivery(() => input.runtime)')
    // Before the push service, which a host with no device registry never starts.
    expect(notify.indexOf('installAgentHookNoticeDelivery(')).toBeLessThan(
      notify.indexOf('const stop = startPhoneNotify(input)')
    )
  })
})
