import {
  researchRunEndKey,
  type ResearchRunEndEvent,
  type ResearchRunEndListener,
  type ResearchRunEndSubscribe
} from '../../../shared/research/research-inbox'

// The host's one lane for "a Run ended" (docs/ASTER-MAC-OFF.md §3, overlaps): the manifest poll,
// the SLURM tracker and the two result-return passes (a desktop over SSH, a home orcad through a
// mirror) all publish here, and the attention service, organize and phone push subscribe, so
// none of them polls for the end itself. Delivery is at least once across emitters; this lane
// already drops the same Run's end when a second emitter saw it within `DEDUPE_MS`.

/** The same Run seen to end by a second emitter within this long is one event. A resumed Run
 *  that ends again later is a new one. */
export const RESEARCH_RUN_END_DEDUPE_MS = 15 * 60_000
const MAX_REMEMBERED = 2000

const listeners = new Set<ResearchRunEndListener>()
const publishedAt = new Map<string, number>()
let resolveWorktreeId: (project: string) => Promise<string | null> | string | null = () => null

/** Returns its unsubscribe. A listener that throws never stops the others or the emitter. */
export const onResearchRunEnd: ResearchRunEndSubscribe = (listener) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The host names a project's workspace for events whose emitter only knew the folder. */
export function setResearchRunEndWorktreeResolver(
  resolver: (project: string) => Promise<string | null> | string | null
): void {
  resolveWorktreeId = resolver
}

export type ResearchRunEndInput = Omit<ResearchRunEndEvent, 'v' | 'worktreeId'> & {
  worktreeId?: string | null
}

function remember(key: string, at: number): void {
  publishedAt.delete(key)
  publishedAt.set(key, at)
  while (publishedAt.size > MAX_REMEMBERED) {
    const oldest = publishedAt.keys().next().value
    if (oldest === undefined) {
      break
    }
    publishedAt.delete(oldest)
  }
}

/**
 * Tells every subscriber that a Run ended. Resolves false when the same Run's end was already
 * published within `RESEARCH_RUN_END_DEDUPE_MS`, so two emitters seeing one end cost one event.
 */
export async function publishResearchRunEnd(
  input: ResearchRunEndInput,
  now: number = Date.now()
): Promise<boolean> {
  const key = researchRunEndKey(input)
  const last = publishedAt.get(key)
  if (last !== undefined && now - last < RESEARCH_RUN_END_DEDUPE_MS) {
    return false
  }
  // Why before the await: two emitters racing on the same end must not both get past the check.
  remember(key, now)
  let worktreeId = input.worktreeId ?? null
  if (worktreeId === null) {
    try {
      worktreeId = (await resolveWorktreeId(input.project)) ?? null
    } catch {
      worktreeId = null
    }
  }
  const event: ResearchRunEndEvent = { ...input, v: 1, worktreeId }
  for (const listener of listeners) {
    try {
      listener(event)
    } catch (error) {
      console.warn('[research-run-end] listener failed', error)
    }
  }
  return true
}

/** Test seam: forgets listeners, what was published and the workspace resolver. */
export function resetResearchRunEndEventsForTests(): void {
  listeners.clear()
  publishedAt.clear()
  resolveWorktreeId = () => null
}
