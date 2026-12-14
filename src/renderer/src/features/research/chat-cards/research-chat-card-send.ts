import { sendMessageToAgent } from '@/lib/agent-message-send'
import { translate } from '@/i18n/i18n'
import type { ResearchChatCardChat } from './research-chat-card-types'

/** Why a send to this chat did not go through, in a line the card can show; null when it did. */
function sendFailureText(status: string): string {
  switch (status) {
    case 'not-ready':
      return translate(
        'research.chatCards.send.notReady',
        'The chat is still starting. Try again shortly.'
      )
    case 'unconfirmed':
      return translate(
        'research.chatCards.send.unconfirmed',
        'Delivery could not be confirmed. Check the chat before retrying.'
      )
    default:
      return translate('research.chatCards.send.refused', 'The chat did not accept the request')
  }
}

/**
 * Says something to the agent of the chat the card sits in, as the person would type it. The
 * same send the pages use to tell an agent about a decision. Resolves to an error message, or
 * null once the chat has it.
 */
export async function sendToThisChat(
  chat: Pick<ResearchChatCardChat, 'workspaceId' | 'sessionId'>,
  prompt: string
): Promise<string | null> {
  try {
    const result = await sendMessageToAgent({
      worktreeId: chat.workspaceId,
      target: { kind: 'structured-session', sessionId: chat.sessionId },
      prompt
    })
    return result.status === 'sent' ? null : sendFailureText(result.status)
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause)
  }
}
