/**
 * Reasons a desktop-launched orcad stays up with no client connected (docs/ASTER-MAC-OFF.md D3).
 *
 * A managed orcad idles out after 15 minutes with no clients, terminals, working agents, loaded
 * chat providers, watches or graphs (orcad-managed-idle-exit.ts). With the Mac closed that is
 * not enough: the phone relay, a phone's push subscription, a Run whose results this server
 * carries home, a job held behind the GPU budget, a linked SLURM job and a running worker all need
 * the server, and once it exits nothing restarts it until the Mac returns.
 *
 * Each reason is a probe of the idle monitor, and each has a hard cap: it holds the host for at
 * most `maxHoldMs` counted from the later of when it began holding and the last client request.
 * A person who checks in (the app, the phone) re-arms every cap; a reason that is stuck (a Run
 * record that never ends, a file that cannot be read) lets the host exit when the cap runs out
 * instead of keeping a login node's process alive for ever. A reason whose answer throws counts as
 * busy, like any probe that cannot answer, but under the same cap.
 */
import type { OrcadIdleProbe, OrcadIdleVerdict } from './orcad-idle-exit-monitor'

const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS

/**
 * Caps per reason, and why:
 * - phone-access / phone-alerts, 72 h: a weekend away from the Mac. The phone's own requests are
 *   client activity and re-arm the cap, so a phone that is used keeps its server for good, and one
 *   nobody opened for three days lets the host go.
 * - mirror-runs, 7 d: the longest a Run is normally followed home; matches a training week.
 * - slurm-links, 7 d: half of the tracker's own 14 day give-up, so a link whose job SLURM no
 *   longer reports cannot hold the host to that limit.
 * - graphs, 7 d: a graph waiting on the person's decision for a week is abandoned.
 * - held-jobs, 24 h: a job held behind the budget for a day is the person's to decide (the card
 *   was pushed); the host stops releasing for it only when nobody has come back in that day.
 * - workers, 12 h: one overnight chat; an art director or a loop that is still `working` after 12
 *   hours with no client is stuck.
 */
export const ORCAD_KEEP_ALIVE_NAMES = [
  'phone-access',
  'phone-alerts',
  'mirror-runs',
  'slurm-links',
  'graphs',
  'held-jobs',
  'workers'
] as const

export type OrcadKeepAliveName = (typeof ORCAD_KEEP_ALIVE_NAMES)[number]

export const ORCAD_KEEP_ALIVE_CAPS_MS = {
  'phone-access': 72 * HOUR_MS,
  'phone-alerts': 72 * HOUR_MS,
  'mirror-runs': 7 * DAY_MS,
  'slurm-links': 7 * DAY_MS,
  graphs: 7 * DAY_MS,
  'held-jobs': 24 * HOUR_MS,
  workers: 12 * HOUR_MS
} as const satisfies Record<OrcadKeepAliveName, number>

export type OrcadKeepAliveReason = {
  name: OrcadKeepAliveName
  /** Whether the host is needed for this right now; throws when it cannot tell. */
  busy: () => boolean | Promise<boolean>
}

const registered = new Map<OrcadKeepAliveName, OrcadKeepAliveReason>()

/** A service that starts later (graphs, workers) adds its reason; returns what removes it. */
export function registerOrcadKeepAliveReason(reason: OrcadKeepAliveReason): () => void {
  registered.set(reason.name, reason)
  return () => {
    if (registered.get(reason.name) === reason) {
      registered.delete(reason.name)
    }
  }
}

export function registeredOrcadKeepAliveReasons(): readonly OrcadKeepAliveReason[] {
  return [...registered.values()]
}

export function createOrcadKeepAliveGovernor(input: {
  reasons: () => readonly OrcadKeepAliveReason[]
  /** The last client request, in the clock of `now`; 0 when there was none. */
  lastClientActivityAt: () => number
  caps?: Readonly<Record<OrcadKeepAliveName, number>>
  now?: () => number
  log?: (line: string) => void
}): {
  /**
   * One probe per reason there can be, with a stable name. The idle monitor keeps the list it is
   * given once; each probe looks up its reason on every check, so a service that starts later
   * (graphs, workers) counts from then on, and a reason nobody registered reads as idle.
   */
  probes: () => OrcadIdleProbe[]
  verdict: (reason: OrcadKeepAliveReason) => Promise<OrcadIdleVerdict>
} {
  const caps = input.caps ?? ORCAD_KEEP_ALIVE_CAPS_MS
  const clock = input.now ?? Date.now
  const log = input.log ?? ((line: string) => console.error(line))
  const holding = new Map<string, { since: number; capLogged: boolean }>()

  async function verdict(reason: OrcadKeepAliveReason): Promise<OrcadIdleVerdict> {
    let busy: boolean
    try {
      busy = await reason.busy()
    } catch {
      // Why busy: silence is never evidence of idleness. The cap below still ends it.
      busy = true
    }
    if (!busy) {
      holding.delete(reason.name)
      return 'idle'
    }
    const now = clock()
    const state = holding.get(reason.name) ?? { since: now, capLogged: false }
    holding.set(reason.name, state)
    const anchor = Math.max(state.since, input.lastClientActivityAt())
    if (now - anchor >= caps[reason.name]) {
      if (!state.capLogged) {
        state.capLogged = true
        log(
          `[orcad] keep-alive ${reason.name} reached its ${Math.round(caps[reason.name] / HOUR_MS)} h cap with no client; it no longer holds the host`
        )
      }
      return 'idle'
    }
    state.capLogged = false
    return 'busy'
  }

  return {
    verdict,
    probes: () =>
      ORCAD_KEEP_ALIVE_NAMES.map((name) => ({
        name: `keep-alive:${name}`,
        read: () => {
          const reason = input.reasons().find((entry) => entry.name === name)
          return reason ? verdict(reason) : 'idle'
        }
      }))
  }
}
