/**
 * Telling a chat that a server update ended the background work it was waiting on.
 *
 * An agent often ends its turn while its background shells or subagents run, and expects to be
 * woken when they finish. An update ends them with the provider, so nothing ever wakes that chat.
 * Once the new server answers, each such chat the cut-reply continuation did not already carry on
 * gets one short message asking it to re-check and restart what it still needs. A chat that was
 * truly idle, or waited only on a research watch (saved on the host, it keeps checking), gets none.
 */
import { createHash } from 'node:crypto'
import { PRODUCT_NAME } from '../../../shared/product-brand'
import {
  structuredAgentSessionMessageSendMutation,
  structuredAgentSessionSendBody
} from '../../../shared/structured-agent-session-send-mutation'
import type { ServerUpdateCutChats, ServerUpdateIdentity } from './server-auto-update-policy'
import { continueChatsCutByUpdate, type ServerChatCaller } from './server-chat-activity'

export const SERVER_UPDATE_BACKGROUND_NOTE = `An ${PRODUCT_NAME} server update stopped the background work you had running (background commands and subagents). Check what finished before the update, restart anything still needed, then carry on.`

/** Fixed per update and chat, so a retried send is the same operation and the host's ledger
 *  replays it instead of delivering a second note. Dated by the update, as new ids must be. */
export function backgroundNoteOperationId(update: ServerUpdateIdentity, sessionId: string): string {
  const digest = createHash('sha256')
    .update(JSON.stringify(['server-update-background-note', update.id, sessionId]))
    .digest('hex')
    .slice(0, 32)
  return `${Math.trunc(update.at).toString().padStart(13, '0')}-${digest}`
}

function historyFence(answer: unknown): number | null {
  if (typeof answer !== 'object' || answer === null) {
    return null
  }
  const page: unknown = Reflect.get(answer, 'page')
  const fence: unknown =
    (typeof page === 'object' && page !== null ? Reflect.get(page, 'fence') : undefined) ??
    Reflect.get(answer, 'fence')
  return typeof fence === 'number' && Number.isInteger(fence) && fence > 0 ? fence : null
}

/**
 * Sends the note to each chat once per update. `told` remembers the chats this desktop has told
 * (keyed by update and chat) so a second call for the same update sends nothing; a send whose
 * answer was lost stays untold here, and its retry reuses the operation id the host deduplicates.
 * Returns the chats told by this call.
 */
export async function tellChatsBackgroundWorkStopped(
  caller: ServerChatCaller,
  update: ServerUpdateIdentity,
  sessionIds: readonly string[],
  told: Set<string>
): Promise<string[]> {
  const sent: string[] = []
  for (const sessionId of new Set(sessionIds)) {
    const key = JSON.stringify([update.id, sessionId])
    if (told.has(key)) {
      continue
    }
    try {
      const fence = historyFence(
        await caller.call('agentSession.history', { sessionId, direction: 'tail', limit: 1 })
      )
      if (fence === null) {
        console.warn(`[server-auto-update] Chat ${sessionId} has no fence; it was not told.`)
        continue
      }
      const answer = await caller.call(
        'agentSession.send',
        structuredAgentSessionMessageSendMutation({
          sessionId,
          clientOperationId: backgroundNoteOperationId(update, sessionId),
          expectedRuntimeFence: fence,
          body: structuredAgentSessionSendBody(SERVER_UPDATE_BACKGROUND_NOTE, []),
          // A chat someone already woke gets the note after the reply it is giving.
          delivery: 'queue-if-active'
        })
      )
      if (typeof answer === 'object' && answer !== null && Reflect.get(answer, 'ok') === true) {
        told.add(key)
        sent.push(sessionId)
      } else {
        console.warn(`[server-auto-update] Chat ${sessionId} refused the update note:`, answer)
      }
    } catch (error) {
      console.warn(`[server-auto-update] Could not tell chat ${sessionId} about the update:`, error)
    }
  }
  return sent
}

/** After an update lands: continue the replies it cut, then tell the chats whose background work
 *  it ended and that the continuation did not already carry on. One message per chat at most. */
export async function resumeChatsAfterUpdate(
  caller: ServerChatCaller,
  chats: ServerUpdateCutChats,
  told: Set<string>
): Promise<{ continued: string[]; told: string[] }> {
  const continued =
    chats.mayCut.length > 0 ? await continueChatsCutByUpdate(caller, chats.mayCut) : []
  const carriedOn = new Set(continued)
  const background = chats.background.filter((sessionId) => !carriedOn.has(sessionId))
  return {
    continued,
    told:
      background.length > 0
        ? await tellChatsBackgroundWorkStopped(caller, chats.update, background, told)
        : []
  }
}
