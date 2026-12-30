import { randomUUID } from 'node:crypto'
import type {
  AgentSessionCommandAdmission,
  StructuredAgentSessionCommandRun
} from '../native-chat/agent-session-wire/structured-agent-session-adapter'
import { dispatchClaudeTurn } from './claude-structured-dispatch'
import type { ClaudeSession } from './claude-structured-session-state'

/** `/compact`, with the focus Claude summarizes for as its argument: one line, so the whole of it
 *  reaches the command. */
export function claudeCompactCommandText(instructions?: string): string {
  const focus = instructions?.replace(/\s+/gu, ' ').trim()
  return focus ? `/compact ${focus}` : '/compact'
}

/** Sent like any message, so the slash-command waiter settles it on its result. The translator
 *  makes the command's turn the open one before the send, and that same result ends it. */
export async function dispatchClaudeCommand(
  session: ClaudeSession,
  command: StructuredAgentSessionCommandRun & { instructions?: string }
): Promise<AgentSessionCommandAdmission> {
  const sentUuid = randomUUID()
  session.translator?.beginCommand({
    ...command,
    providerSessionId: session.providerSessionId,
    sentUuid
  })
  try {
    const admission = await dispatchClaudeTurn(session, {
      clientMessageId: command.clientMessageId,
      body: {
        kind: 'message',
        role: 'user',
        blocks: [{ type: 'text', text: claudeCompactCommandText(command.instructions) }]
      },
      ...(command.running.requestedAt === undefined
        ? {}
        : { requestedAt: command.running.requestedAt }),
      sentUuid
    })
    if (admission.state === 'rejected') {
      session.translator?.forgetCommand(command.turnId)
    }
    return admission
  } catch (error) {
    session.translator?.forgetCommand(command.turnId)
    throw error
  }
}
