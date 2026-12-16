import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { ResearchRecordsHost } from './research-host-records'
import { researchChatWaitingCount } from './research-watch-owner-client'
import { researchWatchParkedWhat } from './research-watch-parked-copy'

// A person tidying up may close a chat that waits on jobs without knowing it. Closing never waits
// for this: the count is read after, and the person hears only when there was something waiting.

/** Long enough to read two sentences and reach Undo. */
export const RESEARCH_WATCH_HEADS_UP_MS = 9000

/** How long a close toast waits for the host's answer, so one toast can say the whole thing. */
export const RESEARCH_WATCH_HEADS_UP_WAIT_MS = 350

/**
 * What the chat waits on ("3 jobs"), or null when it waits on nothing or the host cannot be
 * asked. Never rejects.
 */
export function researchChatWaitingWhat(
  host: ResearchRecordsHost,
  sessionId: string
): Promise<string | null> {
  return researchChatWaitingCount(host, sessionId)
    .then(({ jobs, runs }) => (jobs + runs > 0 ? researchWatchParkedWhat(jobs, runs) : null))
    .catch(() => null)
}

/**
 * Reads how many jobs and Runs the chat waits on, then calls `show` with them, only when there
 * are some. A host that cannot be asked says nothing.
 */
export function headsUpResearchChatWaiting(
  host: ResearchRecordsHost,
  sessionId: string,
  show: (what: string) => void
): Promise<void> {
  return researchChatWaitingWhat(host, sessionId).then((what) => {
    if (what !== null) {
      show(what)
    }
  })
}

/** The hub tab closed, but the chat stays (in the sidebar) and is woken there when they end. */
export function researchChatWaitingHiddenText(title: string, what: string): string {
  return translate(
    'research.watchParked.closedTabWaiting',
    'Closed “{{title}}”. It is waiting for {{what}} to end and carries on in the sidebar when they do.',
    { title, what }
  )
}

/** The chat itself was closed: what it waited on is kept for the person when it ends. */
export function researchChatWaitingClosedText(what: string): string {
  return translate(
    'research.watchParked.closedChatWaiting',
    'This chat was waiting for {{what}} to end. When they end, a card in this project’s chat lets you send the results on.',
    { what }
  )
}

/** After a chat was closed for good (deleted): one toast when it was waiting on something. */
export function announceClosedResearchChatWaiting(
  host: ResearchRecordsHost,
  sessionId: string
): Promise<void> {
  return headsUpResearchChatWaiting(host, sessionId, (what) => {
    toast(researchChatWaitingClosedText(what), { duration: RESEARCH_WATCH_HEADS_UP_MS })
  })
}
