/**
 * Which permissions each kind of caller holds, checked once by the dispatcher for every transport.
 *
 * A transport stamps the scope it proved (device token); an unstamped call is
 * this host's own desktop or owner-token CLI. Every non-owner row is deny-by-default: a method is
 * reachable only when its declared permission is in the row.
 */
import { MOBILE_RPC_METHOD_ALLOWLIST } from '../runtime-rpc/runtime-rpc-mobile-method-allowlist'
import { RESEARCH_MIRROR_PEER_METHOD_PREFIX } from '../../../shared/research/research-mirror'
import type { RpcMethodPermission, RuntimeDeviceGrant } from './rpc-method-permission'

export type { RuntimeDeviceGrant }

export type RpcCallerScope =
  | { kind: 'owner' }
  /** `delegated`: a phone a paired desktop holds a child device for; it reaches no further than that
   *  desktop, which is never granted `pairing-admin`. */
  | { kind: 'mobile'; delegated?: boolean }
  /** `phoneAccess`: a phone that paired from a phone-access QR or link (phoneRelay.pair). */
  | { kind: 'runtime-paired'; grants: readonly RuntimeDeviceGrant[]; phoneAccess?: boolean }
  /** Another of the person's servers, sending Runs into a mirror registered here; nothing else. */
  | { kind: 'mirror-peer' }

export const OWNER_RPC_CALLER_SCOPE: RpcCallerScope = { kind: 'owner' }

// Why: a paired desktop, web client or `--host runtime:` CLI is this runtime's full remote UI, so its
// standard set covers what that UI drives here (settings, accounts, skills, SSH and server updates).
// None of these exceeds `workspace`, which already runs commands as the user (see
// rpc-method-permission.ts). Desktop control needs a grant at pairing; pairing admin is never
// granted to this row.
const RUNTIME_PAIRED_STANDARD: ReadonlySet<RpcMethodPermission> = new Set([
  'workspace',
  'settings-write',
  'accounts-admin',
  'skills-admin',
  'host-admin',
  'device-self'
])

const PHONE_RELAY_METHOD_PREFIX = 'phoneRelay.'
const RESEARCH_MIRROR_METHOD_PREFIX = 'researchMirror.'

// The four calls the person's own phone makes to register a project mirror, the same four the
// desktop makes (research-mirror-registration.ts): admit on the target server, adopt on the home
// server, list, and revoke to undo a half-made registration. Nothing else under researchMirror.*
// is opened: the peer methods belong to another server's mirror credential, never to a phone.
const RESEARCH_MIRROR_PHONE_METHODS: ReadonlySet<string> = new Set([
  'researchMirror.list',
  'researchMirror.admit',
  'researchMirror.adopt',
  'researchMirror.revoke'
])

/**
 * Returns the refusal message, or null when the caller may invoke the method. `permission` is
 * undefined for a method this build does not register; only the mobile row answers that by name,
 * because phones read `forbidden` (not `method_not_found`) as "this desktop predates the method".
 */
export function denyRpcMethodForCaller(
  scope: RpcCallerScope,
  methodName: string,
  permission: RpcMethodPermission | undefined
): string | null {
  if (scope.kind === 'mobile') {
    if (!MOBILE_RPC_METHOD_ALLOWLIST.has(methodName)) {
      return `Method '${methodName}' is not available to mobile clients`
    }
    return scope.delegated && permission === 'pairing-admin'
      ? `Method '${methodName}' is not available to a phone connected through a paired desktop`
      : null
  }
  // Why before everything else: a mirror credential is held by another server's runtime, where
  // its agents could read it, so it reaches the mirror methods and nothing else, by name.
  if (scope.kind === 'mirror-peer') {
    return methodName.startsWith(RESEARCH_MIRROR_PEER_METHOD_PREFIX)
      ? null
      : `Method '${methodName}' is not available to another server sending Runs into a mirror.`
  }
  if (scope.kind === 'owner' || permission === undefined) {
    return null
  }
  // Why: phoneRelay.* mints pairings, revokes phones and repoints every phone's relay, so only the
  // desktop managing this host calls it. researchMirror.* registers which servers may send Runs
  // here; a phone may register, list and revoke its own mirrors (the four calls above) so the
  // person can approve a mirror with the Mac off, but nothing else under that prefix.
  if (
    scope.phoneAccess &&
    (methodName.startsWith(PHONE_RELAY_METHOD_PREFIX) ||
      (methodName.startsWith(RESEARCH_MIRROR_METHOD_PREFIX) &&
        !RESEARCH_MIRROR_PHONE_METHODS.has(methodName)))
  ) {
    return `Method '${methodName}' is not available to a phone paired through phone access. Manage phone access from the desktop that manages this server.`
  }
  return !RUNTIME_PAIRED_STANDARD.has(permission) &&
    !scope.grants.some((grant) => grant === permission)
    ? `Method '${methodName}' needs the '${permission}' permission, which this paired client was not granted when it paired.`
    : null
}
