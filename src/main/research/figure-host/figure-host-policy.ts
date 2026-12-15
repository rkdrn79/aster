// Who draws a figure's preview when both could: the desktop's renderer (full fidelity, a vector
// PDF) wins whenever its stamp in the project is fresh, and this host draws only what it leaves.
// One owner per version, so the two never write the same files at once: the host takes a
// `figures preview` request only once the desktop has left it unanswered for a while, never
// overwrites a desktop render of the same version, and stops drawing scene changes the moment the
// desktop's stamp is fresh again (the desktop redraws the host's drafts itself).

/** The desktop stamps every 30 s; an older stamp means it is not rendering this project now. */
export const DESKTOP_FRESH_MS = 75_000
/** A request the desktop has not picked up within this long is the host's to answer. */
export const REQUEST_GRACE_MS = 10_000
/** How often the host stamps a project it looks after, and how old its stamp may get. */
export const HOST_STAMP_EVERY_MS = 30_000

/** Whether a stamp's `at` is recent enough to count. */
export function stampFresh(at: unknown, now: number, freshMs = DESKTOP_FRESH_MS): boolean {
  const time = typeof at === 'string' ? Date.parse(at) : Number.NaN
  return Number.isFinite(time) && now - time < freshMs && time - now < freshMs
}

/** Whether the host answers a `figures preview` request now, or leaves it to the desktop. */
export function hostTakesRequest(input: {
  desktopFresh: boolean
  requestedAt: number
  now: number
}): boolean {
  return !input.desktopFresh || input.now - input.requestedAt >= REQUEST_GRACE_MS
}

type SidecarLike = { sceneSha256?: unknown; renderer?: unknown; failure?: unknown } | null

/**
 * Whether the sidecar already holds a desktop render of this version, which the host must never
 * replace with its draft (the desktop's has the vector PDF and the exact pixels).
 */
export function desktopRendered(sidecar: SidecarLike, sceneSha256: string): boolean {
  return (
    sidecar !== null &&
    sidecar.sceneSha256 === sceneSha256 &&
    sidecar.renderer !== 'host' &&
    !sidecar.failure
  )
}

/** A failure the host recorded for this version that another try would repeat. */
export function knownHostFailure(sidecar: SidecarLike, sceneSha256: string): boolean {
  const failure = sidecar?.failure
  if (!failure || typeof failure !== 'object') {
    return false
  }
  return (
    Reflect.get(failure, 'sceneSha256') === sceneSha256 &&
    Reflect.get(failure, 'retryable') === false
  )
}
