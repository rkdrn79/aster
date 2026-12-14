import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ZodError } from 'zod'
import type { DesktopBrowserBridgeRequest } from '../../../shared/desktop-browser-bridge-protocol'
import { ResearchRemoteRefusal } from './research-remote-run-deps'
import { executeDesktopResearchBridgeRequest } from './research-remote-run-bridge'
import {
  launchResearchRemoteRun,
  planResearchRemoteRun,
  readResearchGpuAllServers
} from './research-remote-run-service'

vi.mock('./research-remote-run-service', () => ({
  planResearchRemoteRun: vi.fn(),
  launchResearchRemoteRun: vi.fn(),
  readResearchGpuAllServers: vi.fn()
}))

const audit = vi.fn()
const host = { targetId: 'ssh-alpha', hostLabel: 'ALPHA', audit }
const request = (
  method: string,
  params: Record<string, unknown> = {}
): DesktopBrowserBridgeRequest => ({ type: 'request', requestId: 'r1', method, params })

beforeEach(() => {
  vi.clearAllMocks()
})

describe('what the desktop does with a placement request from a server', () => {
  it('answers for the server it came from, which is the project’s home', async () => {
    vi.mocked(planResearchRemoteRun).mockResolvedValue({ plan: null, refusals: [] })
    vi.mocked(launchResearchRemoteRun).mockResolvedValue({
      run: 'lora/x',
      server: 'Beta',
      runDirectory: '/s/r',
      projectRoot: '/s/r/repo',
      launcher: 'detached',
      phase: 'shipping',
      watchCommand: 'aster research watch --run lora/x --on exit'
    })
    vi.mocked(readResearchGpuAllServers).mockResolvedValue({ servers: [], note: null })
    const params = { server: 'Beta' }

    expect(
      await executeDesktopResearchBridgeRequest(request('researchRemote.plan', params), host)
    ).toEqual({
      ok: true,
      result: { plan: null, refusals: [] }
    })
    expect(planResearchRemoteRun).toHaveBeenCalledWith(params, 'ssh-alpha')
    await executeDesktopResearchBridgeRequest(request('researchRemote.launch', params), host)
    expect(launchResearchRemoteRun).toHaveBeenCalledWith(params, 'ssh-alpha')
    await executeDesktopResearchBridgeRequest(request('researchGpu.statusAll'), host)
    expect(readResearchGpuAllServers).toHaveBeenCalledWith('ssh-alpha')
    expect(audit).toHaveBeenCalledWith('researchRemote.plan from ALPHA: ok')
  })

  it('turns a refusal into a plain reason, never a crash', async () => {
    vi.mocked(launchResearchRemoteRun).mockRejectedValue(
      new ResearchRemoteRefusal('Beta is not in .aster/hosts.json')
    )
    expect(
      await executeDesktopResearchBridgeRequest(request('researchRemote.launch'), host)
    ).toEqual({
      ok: false,
      error: { code: 'research_refused', message: 'Beta is not in .aster/hosts.json' }
    })
  })

  it('refuses a request it cannot read, and any other failure, with its words', async () => {
    vi.mocked(planResearchRemoteRun).mockImplementation(() => {
      throw new ZodError([
        { code: 'custom', path: ['project'], message: 'Use an absolute path', input: 'x' }
      ])
    })
    const bad = await executeDesktopResearchBridgeRequest(request('researchRemote.plan'), host)
    expect(bad).toMatchObject({
      ok: false,
      error: { code: 'invalid_argument', message: expect.stringContaining('Use an absolute path') }
    })
    vi.mocked(planResearchRemoteRun).mockRejectedValue(new Error('ssh: connection refused'))
    expect(await executeDesktopResearchBridgeRequest(request('researchRemote.plan'), host)).toEqual(
      {
        ok: false,
        error: { code: 'runtime_error', message: 'ssh: connection refused' }
      }
    )
  })

  it('does not start a request that was cancelled, and knows no other method', async () => {
    const cancelled = new AbortController()
    cancelled.abort()
    const result = await executeDesktopResearchBridgeRequest(
      request('researchRemote.plan'),
      host,
      cancelled.signal
    )
    expect(result).toMatchObject({ ok: false, error: { code: 'research_cancelled' } })
    expect(planResearchRemoteRun).not.toHaveBeenCalled()
    expect(await executeDesktopResearchBridgeRequest(request('terminal.send'), host)).toMatchObject(
      { ok: false, error: { code: 'research_not_forwarded' } }
    )
  })
})
