// "When jobs end": what Aster does with a watch event for an agent chat. One setting in the
// Research pane, read by the host that runs the watch service (the desktop, or an Aster server
// that holds a pushed copy), so a server's chats follow the person's choice too.

export const RESEARCH_WATCH_WAKE_MODES = ['batch', 'immediate', 'notify'] as const
export type ResearchWatchWakeMode = (typeof RESEARCH_WATCH_WAKE_MODES)[number]

/** Wake-ups are batched unless the person asks otherwise. */
export const DEFAULT_RESEARCH_WATCH_WAKE_MODE: ResearchWatchWakeMode = 'batch'

export type ResearchWatchWakeGlobalSettings = {
  /** Absent means `batch`. */
  researchWatchWakeMode?: ResearchWatchWakeMode
}

/** Saved settings from any version: a missing or unknown value takes the default. */
export function normalizeResearchWatchWakeMode(value: unknown): ResearchWatchWakeMode {
  return (
    RESEARCH_WATCH_WAKE_MODES.find((mode) => mode === value) ?? DEFAULT_RESEARCH_WATCH_WAKE_MODE
  )
}

/** The batching limits; the setting picks the mode, these stay the same everywhere. */
export const RESEARCH_WATCH_BATCH_LIMITS = {
  /** Events for one chat that fire within this long of the first become one wake-up. */
  windowMs: 3 * 60_000,
  /** At most this many wake-ups per chat per hour; the rest ride in the next one. */
  maxWakeUpsPerHour: 4,
  /** No pass for this long (the app was closed or the machine asleep): what ended meanwhile is
   *  held for the person instead of waking the agent on its own. */
  catchUpGapMs: 10 * 60_000
} as const
