// Who renders figure previews for the whole app. Every window that could (the main window, a
// project window, a project side) registers here, and only one of them, the leader, is sent the
// background tick and told it leads. The leader is the best-placed window that is registered: the
// main window knows every project, a project window only what the main window mirrored to it. When
// the leader goes away, or a better-placed window arrives, the next one takes over, so exactly one
// renderer renders and starts art directors at any time.

/** Lower leads first: the main window, then a project window, then a project side. */
export const TICK_RANKS = { app: 0, window: 1, side: 2 } as const

export const TICK_CHANNEL = 'researchFigures:backgroundTick'
export const LEADER_CHANNEL = 'researchFigures:backgroundLeader'

export type TickTarget = {
  id: number
  isDestroyed: () => boolean
  send: (channel: string, ...args: unknown[]) => void
}

export function tickRankFrom(value: unknown): number {
  if (value === 'app') {
    return TICK_RANKS.app
  }
  return value === 'window' ? TICK_RANKS.window : TICK_RANKS.side
}

type Candidate = { target: TickTarget; rank: number; order: number }

/**
 * The election. `onLeaderChange` is told when the first registered tick target changes (null:
 * none left), so the owner can start or stop its timer.
 */
export function createFigureTickHub(
  options: { onLeaderChange?: (id: number | null) => void } = {}
) {
  const candidates = new Map<number, Candidate>()
  let order = 0
  let leaderId: number | null = null

  const notify = (target: TickTarget, leads: boolean): void => {
    if (!target.isDestroyed()) {
      target.send(LEADER_CHANNEL, leads)
    }
  }

  /** The best-placed live candidate; among equals the one that registered first (no flapping). */
  function best(): Candidate | null {
    let found: Candidate | null = null
    for (const candidate of candidates.values()) {
      if (candidate.target.isDestroyed()) {
        continue
      }
      if (
        !found ||
        candidate.rank < found.rank ||
        (candidate.rank === found.rank && candidate.order < found.order)
      ) {
        found = candidate
      }
    }
    return found
  }

  function elect(forceTell: number | null = null): void {
    const next = best()
    const nextId = next?.target.id ?? null
    if (nextId !== leaderId) {
      const previous = leaderId === null ? undefined : candidates.get(leaderId)
      leaderId = nextId
      if (previous) {
        notify(previous.target, false)
      }
      if (next) {
        notify(next.target, true)
      }
      options.onLeaderChange?.(nextId)
    } else if (next && forceTell === next.target.id) {
      // Why again: a page that reloaded registers anew with no memory of leading.
      notify(next.target, true)
    }
  }

  return {
    /** A window offers to render. Registering again (a reload) keeps its place in line. */
    register(target: TickTarget, rank: number): void {
      const known = candidates.get(target.id)
      candidates.set(target.id, { target, rank, order: known?.order ?? (order += 1) })
      elect(target.id)
    },
    /** A window stops offering (closed, or its page unloaded). */
    unregister(id: number): void {
      candidates.delete(id)
      elect()
    },
    /** Sends the tick to the leader, dropping any registered window that has gone. */
    tick(): void {
      for (const [id, candidate] of candidates) {
        if (candidate.target.isDestroyed()) {
          candidates.delete(id)
        }
      }
      elect()
      const leader = leaderId === null ? undefined : candidates.get(leaderId)
      if (leader) {
        leader.target.send(TICK_CHANNEL)
      }
    },
    leader: (): number | null => leaderId,
    size: (): number => candidates.size
  }
}

export type FigureTickHub = ReturnType<typeof createFigureTickHub>
