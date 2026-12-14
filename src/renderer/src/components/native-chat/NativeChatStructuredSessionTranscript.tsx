import type { ComponentProps } from 'react'
import { ResearchChatCardsProvider } from '@/features/research/chat-cards/ResearchChatCardsProvider'
import { NativeChatMessageList } from './NativeChatMessageList'
import type { useStructuredAgentSession } from './use-structured-agent-session'

type StructuredController = ReturnType<typeof useStructuredAgentSession>
type MessageListProps = ComponentProps<typeof NativeChatMessageList>

/**
 * The structured chat's transcript: its message list, with the decisions the project waits on
 * (research cards) drawn as rows among the messages. A chat outside a research project gets none.
 */
export function NativeChatStructuredSessionTranscript({
  sessionId,
  workspaceId,
  controller,
  ...list
}: Pick<
  MessageListProps,
  | 'ref'
  | 'session'
  | 'isVisible'
  | 'stopping'
  | 'awaitingInput'
  | 'onLinkClick'
  | 'runtimeContext'
  | 'deliveryNotices'
> & {
  sessionId: string
  workspaceId: ComponentProps<typeof ResearchChatCardsProvider>['workspaceId']
  controller: Pick<
    StructuredController,
    | 'epoch'
    | 'contextClear'
    | 'journalItems'
    | 'submissions'
    | 'latestTurn'
    | 'hostWork'
    | 'subagentRoster'
    | 'railOutline'
    | 'isWorking'
    | 'workingStartedAt'
    | 'settledTurns'
    | 'turnActivity'
  >
}): React.JSX.Element {
  return (
    <ResearchChatCardsProvider
      sessionId={sessionId}
      workspaceId={workspaceId}
      isVisible={list.isVisible ?? true}
      isWorking={controller.isWorking}
    >
      <NativeChatMessageList
        // A rewind or a /clear replaces the conversation; nothing the old one held carries over.
        key={`${controller.epoch}:${controller.contextClear.clears}`}
        {...list}
        journalItems={controller.journalItems}
        journalSubmissions={controller.submissions}
        journalLatestTurn={controller.latestTurn}
        journalHostWork={controller.hostWork}
        subagentRoster={controller.subagentRoster}
        railOutline={controller.railOutline}
        isWorking={controller.isWorking}
        expandSignal={false}
        workingStartedAt={controller.workingStartedAt}
        settledTurns={controller.settledTurns}
        turnActivity={controller.turnActivity}
        allowFileUriLinks={list.onLinkClick !== undefined}
      />
    </ResearchChatCardsProvider>
  )
}
