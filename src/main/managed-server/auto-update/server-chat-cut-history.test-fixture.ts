/** A chat whose latest turn an Orca stop cut, as `agentSession.history` answers it. */
import { agentSessionFailureFact } from '../../../shared/agent-session-failure'
import { agentSessionFailureWords } from '../../../shared/agent-session-failure-words'
import { agentJournalItemKey } from '../../../shared/agent-session-journal-item-key'
import type { AgentJournalRenderItem } from '../../../shared/agent-session-journal-types'
import { orcaShutdownRowClientMessageId } from '../../../shared/native-chat-orca-stop-cut'

export const turnItemId = agentJournalItemKey({
  provider: 'codex',
  threadId: 'thread-1',
  turnId: 'cut',
  ordinal: 1
})

export function cutChatHistory(): unknown {
  const items: AgentJournalRenderItem[] = [
    {
      itemId: agentJournalItemKey({ provider: 'orca', clientMessageId: 'user-1' }),
      revision: 1,
      sequence: 1,
      observedAt: 1,
      body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'train it' }] }
    },
    {
      itemId: turnItemId,
      revision: 2,
      sequence: 2,
      observedAt: 2,
      body: { kind: 'turn', turnId: 'cut', state: 'interrupted', startedAt: 1, completedAt: 5 }
    },
    {
      itemId: agentJournalItemKey({
        provider: 'orca',
        clientMessageId: orcaShutdownRowClientMessageId('chat-cut', 3, 'gen-1')
      }),
      revision: 1,
      sequence: 3,
      observedAt: 6,
      body: {
        kind: 'status',
        ...agentSessionFailureWords(agentSessionFailureFact('providerExited'), {
          agentName: 'Codex',
          surface: 'row'
        }),
        tone: 'error',
        orcaStop: { cause: 'quit' }
      },
      turnScope: { kind: 'turn', turnItemId }
    }
  ]
  return { ok: true, page: { items, submissions: [] } }
}
