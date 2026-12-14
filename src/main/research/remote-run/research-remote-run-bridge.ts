import { ZodError } from 'zod'
import type { DesktopBrowserBridgeRequest } from '../../../shared/desktop-browser-bridge-protocol'
import type { DesktopBrowserBridgeOutcome } from '../../browser/desktop-browser-bridge/desktop-browser-bridge-executor'
import { ResearchRemoteRefusal } from './research-remote-run-deps'
import {
  cancelResearchRemoteRun,
  launchResearchRemoteRun,
  planResearchRemoteRun,
  readResearchGpuAllServers
} from './research-remote-run-service'

/**
 * Runs, on this desktop, a placement request a server forwarded for its own agent. The request
 * is for the host it came from: that server is the home of the project it names, and the only
 * servers it can reach are the ones that project's hosts.json lists.
 */
export async function executeDesktopResearchBridgeRequest(
  request: DesktopBrowserBridgeRequest,
  host: { targetId: string; hostLabel: string; audit(line: string): void },
  signal?: AbortSignal
): Promise<DesktopBrowserBridgeOutcome> {
  const failed = (code: string, message: string): DesktopBrowserBridgeOutcome => {
    host.audit(`${request.method} from ${host.hostLabel}: ${code}`)
    return { ok: false, error: { code, message } }
  }
  if (signal?.aborted) {
    return failed('research_cancelled', 'The request was cancelled before it started.')
  }
  try {
    let result: unknown
    switch (request.method) {
      case 'researchRemote.plan':
        result = await planResearchRemoteRun(request.params, host.targetId)
        break
      case 'researchRemote.launch':
        result = await launchResearchRemoteRun(request.params, host.targetId)
        break
      case 'researchRemote.cancel':
        result = await cancelResearchRemoteRun(request.params, host.targetId)
        break
      case 'researchGpu.statusAll':
        result = await readResearchGpuAllServers(host.targetId)
        break
      default:
        return failed('research_not_forwarded', `${request.method} is not available from a server.`)
    }
    host.audit(`${request.method} from ${host.hostLabel}: ok`)
    return { ok: true, result }
  } catch (error) {
    if (error instanceof ResearchRemoteRefusal) {
      return failed('research_refused', error.message)
    }
    if (error instanceof ZodError) {
      return failed(
        'invalid_argument',
        `The request was not understood: ${error.issues[0]?.message ?? 'invalid'}`
      )
    }
    return failed('runtime_error', error instanceof Error ? error.message : String(error))
  }
}
