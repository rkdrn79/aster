/**
 * What the watch code reads about an owner chat from this runtime's chat host: its name, its last
 * answer, whether its tab is open. Reads only; a missing host answers "unknown" (null).
 */

import type { AgentJournalRenderItem } from '../../shared/agent-session-journal-types'
import { latestStructuredAgentSessionAssistantMessage } from '../../shared/structured-agent-session-latest-request'
import { sliceAtCodeUnitLimit } from '../../shared/surrogate-safe-text-slice'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-registry'

/** About what the new agent needs to know what was promised, short of a whole reply. */
export const RESEARCH_HANDOVER_MESSAGE_MAX = 600
/** How many user turns back the last answer is looked for (wake-ups queue as user turns). */
const TURNS_BACK = 20

/** The chat's name as its host recorded it; null while unnamed or where no host runs. */
export function researchWatchOwnerChatName(sessionId: string): string | null {
  try {
    return (
      getStructuredAgentSessionHost()?.deps.store.getRecord(sessionId)?.conversationName ?? null
    )
  } catch {
    return null
  }
}

/** Longest chat name a handover line carries (`researchWatchHandoverSchema.fromChat`). */
const CHAT_NAME_MAX = 200

/**
 * The closed chat's name for a line the person's agents read: the name the person's own app
 * knows (their rename, sent with their decision) when it sent one, else the host's record, which
 * is the name the chat was given automatically from its first message.
 */
export function researchWatchOwnerDisplayName(
  sessionId: string,
  personsName?: string | null
): string | null {
  const flat = personsName?.replace(/\s+/g, ' ').trim()
  return flat ? sliceAtCodeUnitLimit(flat, CHAT_NAME_MAX) : researchWatchOwnerChatName(sessionId)
}

/** Whether this runtime's chat host has a record of the chat (so it can be reopened). */
export function researchWatchOwnerChatExists(sessionId: string): boolean {
  try {
    return Boolean(getStructuredAgentSessionHost()?.deps.store.getRecord(sessionId))
  } catch {
    return false
  }
}

/**
 * The newest prose the chat's own agent wrote, looking past the user turns after it (a queued
 * wake-up that never ran is one), so a closed chat still says what it last promised.
 */
export function lastResearchChatAnswer(items: readonly AgentJournalRenderItem[]): string {
  let rest = items
  for (let turn = 0; turn < TURNS_BACK && rest.length; turn += 1) {
    const prose = latestStructuredAgentSessionAssistantMessage(rest)
    if (prose.trim()) {
      return prose.trim()
    }
    const lastUser = rest.findLastIndex(
      (item) => item.body.kind === 'message' && item.body.role === 'user'
    )
    if (lastUser === -1) {
      return ''
    }
    rest = rest.slice(0, lastUser)
  }
  return ''
}

/** Cut at a word near the limit, with an ellipsis, so a quote never ends mid-word. */
export function trimResearchHandoverMessage(
  text: string,
  max = RESEARCH_HANDOVER_MESSAGE_MAX
): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) {
    return flat
  }
  const cut = flat.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${space > max * 0.8 ? cut.slice(0, space) : cut}…`
}

/** The chat's last answer from its journal, trimmed; null when it has none or cannot be read. */
export async function researchWatchOwnerLastMessage(sessionId: string): Promise<string | null> {
  const host = getStructuredAgentSessionHost()
  if (!host) {
    return null
  }
  try {
    const answer = lastResearchChatAnswer((await host.journalSnapshot(sessionId)).items)
    return answer ? trimResearchHandoverMessage(answer) : null
  } catch (error) {
    console.warn('[research-watch] could not read the closed chat for its last answer', error)
    return null
  }
}
