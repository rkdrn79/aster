import type { RpcContext } from '../../runtime/rpc/core'
import { BrowserError } from '../../browser/browser-error'
import {
  getDesktopBrowserBridgeRegistry,
  isDesktopBrowserBridgeHostEnabled
} from '../../runtime/desktop-browser-bridge/desktop-browser-bridge-registry'
import {
  DESKTOP_BROWSER_BRIDGE_UNAVAILABLE_CODE,
  DESKTOP_RESEARCH_BRIDGE_UNAVAILABLE_MESSAGE,
  type DesktopResearchBridgeMethod
} from '../../../shared/desktop-browser-bridge-protocol'
import type { ResearchGpuAllServersStatus } from '../../../shared/research/research-gpu-agent-status'
import {
  researchRemoteRunRequestSchema,
  type ResearchRemoteRunCancelled,
  type ResearchRemoteRunLaunched,
  type ResearchRemoteRunPlanResult
} from '../../../shared/research/research-remote-run'
import { NOT_MIRRORED, routeThroughMirror } from '../mirror/research-mirror-route'
import {
  mirrorRegistrationSuggestion,
  researchMirrorHomeDeps,
  syncResearchMirrorRuns
} from '../mirror/research-mirror-service'
import {
  cancelResearchRemoteRun,
  launchResearchRemoteRun,
  planResearchRemoteRun,
  readResearchGpuAllServers
} from './research-remote-run-service'

/** A plan reads several servers over SSH and one preflight; a launch re-plans before it accepts. */
const FORWARD_TIMEOUT_MS: Record<DesktopResearchBridgeMethod, number> = {
  'researchRemote.plan': 8 * 60_000,
  'researchRemote.launch': 8 * 60_000,
  'researchRemote.cancel': 2 * 60_000,
  'researchGpu.statusAll': 3 * 60_000
}

const inFlight = new Set<Promise<void>>()

function mirrorDeps() {
  return {
    ...researchMirrorHomeDeps(),
    afterLaunch: (work: Promise<void>) => {
      const tracked: Promise<void> = work
        .then(() => syncResearchMirrorRuns())
        .catch((error: unknown) => console.warn('[research-mirror] launch failed', error))
        .finally(() => inFlight.delete(tracked))
      inFlight.add(tracked)
    }
  }
}

/**
 * Where a placement request is answered. A desktop answers it itself, for projects on this
 * computer. A server's orcad answers it through a mirror the person registered, over their own
 * relay, when the project has one for that server; otherwise it hands the request to the desktop
 * attached to it, and says so plainly when none is. What comes back has the same shape either
 * way, so each method has its own result type.
 */
export function routeResearchRemoteRpc(
  context: RpcContext,
  method: 'researchRemote.plan',
  params: unknown
): Promise<ResearchRemoteRunPlanResult>
export function routeResearchRemoteRpc(
  context: RpcContext,
  method: 'researchRemote.launch',
  params: unknown
): Promise<ResearchRemoteRunLaunched>
export function routeResearchRemoteRpc(
  context: RpcContext,
  method: 'researchRemote.cancel',
  params: unknown
): Promise<ResearchRemoteRunCancelled>
export function routeResearchRemoteRpc(
  context: RpcContext,
  method: 'researchGpu.statusAll',
  params: unknown
): Promise<ResearchGpuAllServersStatus>
export async function routeResearchRemoteRpc(
  context: RpcContext,
  method: DesktopResearchBridgeMethod,
  params: unknown
): Promise<unknown> {
  if (process.versions.electron) {
    switch (method) {
      case 'researchRemote.plan':
        return planResearchRemoteRun(params, null)
      case 'researchRemote.launch':
        return launchResearchRemoteRun(params, null)
      case 'researchRemote.cancel':
        return cancelResearchRemoteRun(params, null)
      case 'researchGpu.statusAll':
        return readResearchGpuAllServers(null)
    }
  }
  // Why only the local CLI: a paired client calling this server is never bounced to a desktop.
  if (context.caller?.kind !== 'local-cli') {
    throw new Error('Placing a Run is done from a terminal on the server the Run starts from.')
  }
  if (method === 'researchGpu.statusAll') {
    return forwardToDesktop(context, method, params)
  }
  const mirrored = await routeThroughMirrorFor(method, params)
  if (mirrored !== NOT_MIRRORED) {
    return mirrored
  }
  const parsed = researchRemoteRunRequestSchema.safeParse(params)
  if (method !== 'researchRemote.plan' || !parsed.success) {
    return forwardToDesktop(context, method, params)
  }
  // No mirror yet: the desktop carries it, and with this server's relay on, a card offers one.
  const request = parsed.data
  try {
    const planned = await forwardToDesktop(context, method, params)
    const registration = await mirrorRegistrationSuggestion(request, 'optional')
    return isRecord(planned) && registration
      ? { ...planned, route: 'desktop', registration }
      : planned
  } catch (error) {
    const registration = desktopAbsent(error)
      ? await mirrorRegistrationSuggestion(request, 'no-desktop')
      : null
    if (!registration) {
      throw error
    }
    return {
      plan: null,
      refusals: [
        `${request.server} has no registered mirror for this project, and no Aster desktop is attached to carry the Run.`
      ],
      route: 'relay',
      registration
    } satisfies ResearchRemoteRunPlanResult
  }
}

function routeThroughMirrorFor(
  method: 'researchRemote.plan' | 'researchRemote.launch' | 'researchRemote.cancel',
  params: unknown
): Promise<unknown> {
  const deps = mirrorDeps()
  switch (method) {
    case 'researchRemote.plan':
      return routeThroughMirror(deps, method, params)
    case 'researchRemote.launch':
      return routeThroughMirror(deps, method, params)
    case 'researchRemote.cancel':
      return routeThroughMirror(deps, method, params)
  }
}

function forwardToDesktop(
  context: RpcContext,
  method: DesktopResearchBridgeMethod,
  params: unknown
): Promise<unknown> {
  if (!isDesktopBrowserBridgeHostEnabled()) {
    return Promise.reject(
      new BrowserError(
        DESKTOP_BROWSER_BRIDGE_UNAVAILABLE_CODE,
        DESKTOP_RESEARCH_BRIDGE_UNAVAILABLE_MESSAGE
      )
    )
  }
  return getDesktopBrowserBridgeRegistry(context.runtime).forward(
    { method, params: isRecord(params) ? { ...params } : {} },
    { timeoutMs: FORWARD_TIMEOUT_MS[method], signal: context.signal }
  )
}

function desktopAbsent(error: unknown): boolean {
  return error instanceof BrowserError && error.code === DESKTOP_BROWSER_BRIDGE_UNAVAILABLE_CODE
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
