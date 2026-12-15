import { RuntimeRpcCallError } from '@/runtime/runtime-rpc-result'
import { RESEARCH_RECORD_CHANGED_CODE } from '../../../../shared/research/research-inbox'

/**
 * What the inbox needs from the phone's paired servers: who they are and one call to each. The
 * screens use this and never the transport, so tests and the e2e fake host stand in for a server.
 * The production implementation is `phone-inbox-paired-api.ts`, installed by the shell.
 */
export type PhoneInboxHostApi = {
  hosts: () => { id: string; name: string; active: boolean }[]
  call: <T>(
    hostId: string,
    method: string,
    params?: unknown,
    options?: { timeoutMs?: number }
  ) => Promise<T>
}

let installed: PhoneInboxHostApi | null = null

export function installPhoneInboxHostApi(api: PhoneInboxHostApi | null): void {
  installed = api
}

/** The installed host API; reading it before the shell installed one is a bug, so it says so. */
export function getPhoneInboxHostApi(): PhoneInboxHostApi {
  if (!installed) {
    throw new Error('The phone inbox has no server connection installed.')
  }
  return installed
}

function codeOf(cause: unknown): string | null {
  if (cause instanceof RuntimeRpcCallError) {
    return cause.code
  }
  const code = cause instanceof Error && 'code' in cause ? cause.code : undefined
  return typeof code === 'string' ? code : null
}

/** The server refused a decision because the record changed after the phone listed it. */
export function isStaleDecisionError(cause: unknown): boolean {
  return codeOf(cause) === RESEARCH_RECORD_CHANGED_CODE
}

// The codes a call gets when the server never saw it (as research-host-records.ts lists them),
// and `host_unreachable`, which `callPairedHost` throws for no answer at all.
const UNREACHABLE_CODES = new Set([
  'host_unreachable',
  'remote_runtime_unavailable',
  'runtime_unavailable',
  'runtime_manually_disconnected',
  'runtime_timeout',
  'runtime_environment_changed'
])

/** The server never saw the call: not connected, timed out, or disconnected by the person. */
export function isHostUnreachableError(cause: unknown): boolean {
  const code = codeOf(cause)
  return code !== null && UNREACHABLE_CODES.has(code)
}

/** A server older than the method answers `method_not_found`; the phone degrades, not fails. */
export function isMethodMissingError(cause: unknown): boolean {
  return (
    codeOf(cause) === 'method_not_found' || /unknown method|method_not_found/i.test(String(cause))
  )
}
