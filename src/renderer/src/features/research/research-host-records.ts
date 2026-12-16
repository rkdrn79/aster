import { translate } from '@/i18n/i18n'
import { isWebClientLocation } from '@/lib/web-client-location'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { RuntimeRpcCallError } from '@/runtime/runtime-rpc-result'
import { structuredAgentSessionTargetForHost } from '@/runtime/structured-agent-session-owner'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { isResearchExperimentSlug } from '../../../../shared/research/research-run-reference'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'

/**
 * One path per research record call. A project on this computer goes through the desktop's
 * `research*:` IPC, as before; a project on a server goes to that server's own runtime, whose
 * allowlisted `research*.*` method calls the same harness function on its copy of the records
 * (src/main/runtime/rpc/methods/research-host-records.ts). The web client has no IPC bridges
 * (its `window.api` answers unknown calls with defaults), so there a local call goes to the paired
 * host the same way.
 */

/** The workspace whose records a call reads or decides. */
export type ResearchRecordsHost = { hostId: string; workspaceId: string }

/** The same workspace with its path on its host, which local IPC calls take. */
export type ResearchRecordsOwner = ResearchRecordsHost & { workspacePath: string }

// Why a floor: a server read crosses SSH; it never polls faster than the local one, and not
// faster than the Runs and catalog reads poll a server (30 s).
const REMOTE_POLL_FLOOR_MS = 30_000

// The answers a call gets when the server never saw it: the tunnel is down, the runtime does not
// answer, the person disconnected it, or it was re-paired while the call was out.
const OFFLINE_CODES = new Set([
  'remote_runtime_unavailable',
  'runtime_unavailable',
  'runtime_manually_disconnected',
  'runtime_timeout',
  'runtime_environment_changed'
])

export function researchHostOfflineText(): string {
  return translate('research.hostRecords.offline', 'Server not connected')
}

function researchHostUpdateText(): string {
  return translate(
    'research.hostRecords.updateNeeded',
    'This server runs an older Aster. Update it from the desktop (Settings → SSH) to see this here.'
  )
}

/** The server that owns the project is not reachable now; nothing was read or decided. */
export class ResearchHostOfflineError extends Error {
  constructor() {
    super(researchHostOfflineText())
    this.name = 'ResearchHostOfflineError'
  }
}

export function isResearchHostOffline(cause: unknown): boolean {
  return cause instanceof ResearchHostOfflineError
}

/** The runtime that answers for this host's records; null for a host no runtime serves. */
export function researchRecordsTarget(hostId: string): RuntimeClientTarget | null {
  return structuredAgentSessionTargetForHost(hostId)
}

/** Whether this host's records can be read: this computer, or a server with its own runtime. */
export function researchRecordsReachable(hostId: string): boolean {
  return researchRecordsTarget(hostId) !== null
}

/** The catalog slug of an Experiment whose host can answer record calls. */
export function researchRecordsSlug(experiment: ExperimentRecord | undefined): string | null {
  const slug = experiment?.catalogSlug
  if (!experiment || !slug) {
    return null
  }
  // Why the slug check: agents paste it into shell commands, as harnessExperimentSlug refuses.
  return isResearchExperimentSlug(slug) && researchRecordsReachable(experiment.hostId) ? slug : null
}

/** The desktop's IPC answers for this host: this computer, in the desktop app. */
export function researchRecordsUseIpc(hostId: string): boolean {
  return hostId === LOCAL_EXECUTION_HOST_ID && !isWebClientLocation()
}

/** A local poll interval as it applies to this host; a server is never polled faster. */
export function researchRecordsPollMs(hostId: string, localMs: number): number {
  return hostId === LOCAL_EXECUTION_HOST_ID ? localMs : Math.max(localMs, REMOTE_POLL_FLOOR_MS)
}

/** Whether a failed read or write says the server was not reachable, rather than refusing it. */
export function isHostUnreachableCause(cause: unknown): boolean {
  if (cause instanceof ResearchHostOfflineError) {
    return true
  }
  if (cause instanceof RuntimeRpcCallError) {
    return OFFLINE_CODES.has(cause.code)
  }
  return /remote_runtime_unavailable|runtime_unavailable|runtime_manually_disconnected|runtime_timeout|runtime_environment_changed/.test(
    cause instanceof Error ? cause.message : String(cause)
  )
}

function hostFailure(cause: unknown): unknown {
  if (cause instanceof RuntimeRpcCallError) {
    if (OFFLINE_CODES.has(cause.code)) {
      return new ResearchHostOfflineError()
    }
    if (cause.code === 'method_not_found') {
      return new Error(researchHostUpdateText())
    }
  }
  return cause
}

/** Calls `method` on the host's runtime with the workspace named by selector, not by path. */
export async function callResearchHost<R>(
  host: ResearchRecordsHost,
  method: string,
  params: Record<string, unknown>
): Promise<R> {
  const target = researchRecordsTarget(host.hostId)
  if (!target) {
    throw new ResearchHostOfflineError()
  }
  try {
    return await callRuntimeRpc<R>(target, method, {
      ...params,
      worktree: `id:${host.workspaceId}`
    })
  } catch (cause) {
    throw hostFailure(cause)
  }
}

type IpcCall<P, R> = (params: P) => Promise<R>

/**
 * A record call by host: the IPC bridge `pick` returns for a local project, else `method` on the
 * project's runtime. `fromHost` reshapes a host answer that differs from the IPC one.
 */
export function hostRecord<P extends { workspacePath: string }, R>(
  method: string,
  pick: (api: Window['api']) => IpcCall<P, R> | undefined,
  fromHost?: (answer: unknown) => R
): (host: ResearchRecordsHost, params: P) => Promise<R> {
  return async (host, params) => {
    const ipc = researchRecordsUseIpc(host.hostId) ? pick(window.api) : undefined
    if (ipc) {
      return ipc(params)
    }
    const { workspacePath: _workspacePath, ...rest } = params
    if (!fromHost) {
      return callResearchHost<R>(host, method, rest)
    }
    return fromHost(await callResearchHost<unknown>(host, method, rest))
  }
}
