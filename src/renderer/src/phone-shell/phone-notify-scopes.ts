import { sameKey } from './phone-notify-keys'

// One service-worker registration holds one push subscription, and each server signs its pushes
// with its own VAPID key. So each paired server gets a registration of its own, at a scope named
// for it, and switching the active server leaves every other server's subscription alone. The
// worker script is the same file; only the scope differs, and a tapped notification tells the
// page which scope it came from, which names the server.

export const PUSH_SCOPES_STORAGE_KEY = 'orca.web.pushScopes.v1'
/** Where the single registration of the one-server phone lived; it stays one server's. */
export const LEGACY_PUSH_SCOPE = './'

type ScopeMap = Record<string, string>
type ScopeStorage = Pick<Storage, 'getItem' | 'setItem'>

/** Which scope each paired server's subscription lives at, by the server's environment id. */
export function readPushScopeMap(storage: Pick<Storage, 'getItem'>): ScopeMap {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(PUSH_SCOPES_STORAGE_KEY) ?? '{}')
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {}
    }
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length > 0
      )
    )
  } catch {
    return {}
  }
}

function writePushScopeMap(storage: ScopeStorage, map: ScopeMap): void {
  try {
    storage.setItem(PUSH_SCOPES_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Storage full or blocked: the scope is derived from the id again next time.
  }
}

/** The scope a server gets when nothing older claims it: `./push/<id>/`, inside the worker's folder. */
export function ownPushScope(hostId: string): string {
  return `./push/${encodeURIComponent(hostId)}/`
}

/** `./` resolved against the page, as the worker's `registration.scope` spells it. */
export function absolutePushScope(scope: string, base: string): string {
  return new URL(scope, base).href
}

/** The server a tapped notification came from, or null when its scope names none. */
export function hostIdForPushScope(
  absoluteScope: string | null | undefined,
  map: ScopeMap,
  base: string
): string | null {
  if (!absoluteScope) {
    return null
  }
  for (const [hostId, scope] of Object.entries(map)) {
    if (absolutePushScope(scope, base) === absoluteScope) {
      return hostId
    }
  }
  // Why the path: an own scope is derived from the id, so it names its server without a record.
  try {
    const own = /\/push\/([^/]+)\/$/.exec(new URL(absoluteScope).pathname)
    return own ? decodeURIComponent(own[1]) : null
  } catch {
    return null
  }
}

/** The part of a service-worker registration the scope choice reads. */
export type PushScopeRegistration = {
  scope: string
  pushManager: {
    getSubscription: () => Promise<{ options: { applicationServerKey: ArrayBuffer | null } } | null>
  }
}

/**
 * The scope for a server's subscription. A server already mapped keeps its scope. A subscription
 * left at `./` by the one-server phone goes to the server whose key signed it, once; every other
 * server gets its own scope. Nothing here unsubscribes anything.
 */
export async function resolvePushScope(input: {
  hostId: string
  publicKey: string
  registrations: readonly PushScopeRegistration[]
  base: string
  storage: ScopeStorage
}): Promise<string> {
  const { hostId, publicKey, registrations, base, storage } = input
  const map = readPushScopeMap(storage)
  const known = map[hostId]
  if (known) {
    return known
  }
  const legacyHref = absolutePushScope(LEGACY_PUSH_SCOPE, base)
  const legacyTaken = Object.values(map).some(
    (scope) => absolutePushScope(scope, base) === legacyHref
  )
  const legacy = registrations.find((registration) => registration.scope === legacyHref)
  const subscription = !legacyTaken && legacy ? await legacy.pushManager.getSubscription() : null
  const scope =
    subscription && sameKey(subscription.options.applicationServerKey, publicKey)
      ? LEGACY_PUSH_SCOPE
      : ownPushScope(hostId)
  writePushScopeMap(storage, { ...map, [hostId]: scope })
  return scope
}

/** Drops a forgotten server's scope record (its registration is the browser's to clean up). */
export function forgetPushScope(hostId: string, storage: ScopeStorage): void {
  const { [hostId]: _removed, ...rest } = readPushScopeMap(storage)
  writePushScopeMap(storage, rest)
}
