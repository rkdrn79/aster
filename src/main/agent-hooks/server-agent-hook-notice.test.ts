// Why: locks the /agent-hook/notice loopback contract between the agent hook runtime's notify
// (src/cli/agent-hooks/hook-services.ts, tested there against the same body) and the hook
// server, and its delivery to the person.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AGENT_HOOK_NOTICE_PATHNAME,
  type AgentHookNoticeBody
} from '../../shared/agent-hook-notice'
import { deliverAgentHookNotice } from './agent-hook-notice-delivery'
import { AgentHookServer } from './server'

describe('AgentHookServer /agent-hook/notice', () => {
  let server: AgentHookServer

  beforeEach(async () => {
    server = new AgentHookServer()
    await server.start({ env: 'production' })
  })

  afterEach(() => {
    server.stop()
  })

  it('carries a loop-guard notice to the listener', async () => {
    const notices: AgentHookNoticeBody[] = []
    server.setAgentHookNoticeListener((notice) => notices.push(notice))
    const env = server.buildPtyEnv()
    const response = await fetch(
      `http://127.0.0.1:${env.ORCA_AGENT_HOOK_PORT}${AGENT_HOOK_NOTICE_PATHNAME}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-orca-agent-hook-token': env.ORCA_AGENT_HOOK_TOKEN
        },
        body: JSON.stringify({
          kind: 'loop-guard',
          title: 'An agent keeps repeating a failing step',
          body: 'Bash `ls /missing` failed 4 times in a row.',
          paneKey: 'tab-1:pane-1',
          agentSessionId: '',
          worktreeId: ''
        })
      }
    )
    expect(response.status).toBe(204)
    expect(notices).toEqual([
      {
        kind: 'loop-guard',
        title: 'An agent keeps repeating a failing step',
        body: 'Bash `ls /missing` failed 4 times in a row.',
        paneKey: 'tab-1:pane-1',
        agentSessionId: '',
        worktreeId: ''
      }
    ])
  })

  it('refuses a bad token and ignores bodies that are not notices', async () => {
    const notices: AgentHookNoticeBody[] = []
    server.setAgentHookNoticeListener((notice) => notices.push(notice))
    const env = server.buildPtyEnv()
    const post = (body: string, token = env.ORCA_AGENT_HOOK_TOKEN) =>
      fetch(`http://127.0.0.1:${env.ORCA_AGENT_HOOK_PORT}/agent-hook/notice`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-orca-agent-hook-token': token },
        body
      })
    await expect(post('{"kind":"x","title":"y"}', 'wrong')).resolves.toMatchObject({ status: 403 })
    await expect(post('{"body":"no kind"}')).resolves.toMatchObject({ status: 204 })
    expect(notices).toEqual([])
  })

  it('shows the notice through the runtime notification lane', () => {
    const dispatchPluginNotification = vi.fn(async () => ({ delivered: true }))
    deliverAgentHookNotice(
      { dispatchPluginNotification },
      {
        kind: 'custom-kind',
        title: 'Title',
        body: 'Body',
        paneKey: '',
        agentSessionId: '',
        worktreeId: ''
      }
    )
    expect(dispatchPluginNotification).toHaveBeenCalledWith({
      pluginId: 'Aster',
      title: 'Title',
      body: 'Body'
    })
  })
})
