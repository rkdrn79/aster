// What a tapped push asks the app to open. The payload's target reaches the page through a URL or
// a service-worker message, so it is parsed here and never trusted: a shape this build does not
// know, from a newer host, opens the project's inbox rather than nothing.

/** The target kinds the phone opens; `inbox` is the research inbox of one workspace. */
export type PhoneNotifyOpenTarget =
  | { kind: 'session'; worktreeId: string }
  | { kind: 'run'; worktreeId: string; experiment: string; run: string; title: string }
  /** `item` is a `ResearchInboxItem.id`; null opens the project's list. */
  | { kind: 'inbox'; worktreeId: string; item: string | null }

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

/**
 * Reads a push target. Session, Run and inbox targets are kept as they are; extra fields are
 * ignored. Any other object that still names a workspace (an unknown kind, a Run target missing
 * its Run) becomes that workspace's inbox. Null only when there is nothing to open. Never throws.
 */
export function parsePhoneNotifyOpenTarget(value: unknown): PhoneNotifyOpenTarget | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const worktreeId = text(Reflect.get(value, 'worktreeId'))
  if (!worktreeId) {
    return null
  }
  const kind = Reflect.get(value, 'kind')
  if (kind === 'session') {
    return { kind, worktreeId }
  }
  if (kind === 'run') {
    const experiment = text(Reflect.get(value, 'experiment'))
    const run = text(Reflect.get(value, 'run'))
    if (experiment && run) {
      const title = Reflect.get(value, 'title')
      return { kind, worktreeId, experiment, run, title: typeof title === 'string' ? title : '' }
    }
  }
  return {
    kind: 'inbox',
    worktreeId,
    item: kind === 'inbox' ? text(Reflect.get(value, 'item')) : null
  }
}

/** A tap as it reaches the page: the target and the scope of the registration that showed it. */
export type PhoneNotifyTap = { target: PhoneNotifyOpenTarget; scope: string | null }

/** The service worker's `aster-notify-open` message, or null for any other message. */
export function parsePhoneNotifyMessage(data: unknown): PhoneNotifyTap | null {
  if (
    typeof data !== 'object' ||
    data === null ||
    Reflect.get(data, 'type') !== 'aster-notify-open'
  ) {
    return null
  }
  const target = parsePhoneNotifyOpenTarget(Reflect.get(data, 'target'))
  return target ? { target, scope: text(Reflect.get(data, 'scope')) } : null
}

/** `?notify=<json>&pushScope=<scope>`, the cold start a tap opens. */
export function parsePhoneNotifyLaunch(search: string): PhoneNotifyTap | null {
  const params = new URLSearchParams(search)
  const raw = params.get('notify')
  if (raw === null) {
    return null
  }
  try {
    const target = parsePhoneNotifyOpenTarget(JSON.parse(raw))
    return target ? { target, scope: text(params.get('pushScope')) } : null
  } catch {
    return null
  }
}

/** What the app does with a tap, given which server sent it and which one the app is bound to. */
export type PhoneNotifyRoute =
  | { kind: 'inbox'; hostId: string | null; worktreeId: string; item: string | null }
  | { kind: 'run'; target: Extract<PhoneNotifyOpenTarget, { kind: 'run' }> }
  | { kind: 'session'; target: Extract<PhoneNotifyOpenTarget, { kind: 'session' }> }
  /** The server is not the active one and the target lives in the app: switch to it first. */
  | { kind: 'switch-server'; hostId: string }

/**
 * An inbox target opens on any server (the inbox reads them all); a Run or session lives in the
 * app, which is bound to the active server, so a tap from another server switches to it first.
 */
export function routePhoneNotifyTap(
  tap: PhoneNotifyTap,
  tappedHostId: string | null,
  activeHostId: string | null
): PhoneNotifyRoute {
  const { target } = tap
  if (target.kind === 'inbox') {
    return { kind: 'inbox', hostId: tappedHostId, worktreeId: target.worktreeId, item: target.item }
  }
  if (tappedHostId && activeHostId && tappedHostId !== activeHostId) {
    return { kind: 'switch-server', hostId: tappedHostId }
  }
  return target.kind === 'run' ? { kind: 'run', target } : { kind: 'session', target }
}
