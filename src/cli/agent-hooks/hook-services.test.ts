import { createServer, type IncomingHttpHeaders } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { AGENT_HOOK_NOTICE_PATHNAME, parseAgentHookNotice } from '../../shared/agent-hook-notice'
import { createDefaultServices, resolveAsterCommand } from './hook-services'

type Received = { url?: string; headers: IncomingHttpHeaders; body: string }

const servers: ReturnType<typeof createServer>[] = []

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.close()
  }
})

async function listen(): Promise<{ port: number; received: Received[] }> {
  const received: Received[] = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      received.push({ url: req.url, headers: req.headers, body })
      res.writeHead(204)
      res.end()
    })
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  return { port: address && typeof address === 'object' ? address.port : 0, received }
}

describe('agent hook services', () => {
  it('posts a notice the hook server parses, with the pane and token', async () => {
    const { port, received } = await listen()
    await createDefaultServices({
      ORCA_AGENT_HOOK_PORT: String(port),
      ORCA_AGENT_HOOK_TOKEN: 'secret',
      ORCA_PANE_KEY: 'tab-1:pane-1'
    }).notify({ kind: 'loop-guard', title: 'Title', body: 'Body' })
    expect(received).toHaveLength(1)
    expect(received[0].url).toBe(AGENT_HOOK_NOTICE_PATHNAME)
    expect(received[0].headers['x-orca-agent-hook-token']).toBe('secret')
    expect(parseAgentHookNotice(JSON.parse(received[0].body))).toEqual({
      kind: 'loop-guard',
      title: 'Title',
      body: 'Body',
      paneKey: 'tab-1:pane-1',
      agentSessionId: '',
      worktreeId: ''
    })
  })

  it('fails open with no hook server, and without coordinates', async () => {
    const notice = { kind: 'loop-guard', title: 't', body: 'b' }
    await expect(
      createDefaultServices({ ORCA_AGENT_HOOK_PORT: '1', ORCA_AGENT_HOOK_TOKEN: 't' }).notify(
        notice
      )
    ).resolves.toBeUndefined()
    await expect(createDefaultServices({}).notify(notice)).resolves.toBeUndefined()
  })

  it("calls Aster's own CLI launcher before a global one", () => {
    expect(
      resolveAsterCommand({ ORCA_CLI_COMMAND: '/app/bin/aster', ORCA_CLI_BIN_DIR: '/x' })
    ).toBe('/app/bin/aster')
    expect(resolveAsterCommand({ ORCA_CLI_COMMAND: 'aster-wsl' })).toBe('aster')
    expect(resolveAsterCommand({ ASTER_AGENT_HOOK_CLI: '/fake' })).toBe('/fake')
  })

  it('reports a missing CLI as a failure, never a throw', async () => {
    const result = await createDefaultServices({
      ASTER_AGENT_HOOK_CLI: '/nonexistent/aster'
    }).runAster(['research', 'state', 'brief'], { timeoutMs: 2000 })
    expect(result.code).not.toBe(0)
    expect(result.stdout).toBe('')
  })
})
