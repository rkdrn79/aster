import { NativeChatStructuredSessionStatus } from './NativeChatStructuredSessionStatus'
import type { NativeChatStructuredViewProps } from './native-chat-view-types'
import type { NativeChatLiveSession } from './use-native-chat-live-session'
import type { useStructuredAgentSession } from './use-structured-agent-session'

type StructuredController = ReturnType<typeof useStructuredAgentSession>

/** The strips for a structured chat's background work, fed from its controller. */
export function NativeChatStructuredSessionWorkers(
  props: Pick<NativeChatStructuredViewProps, 'sessionId' | 'isVisible' | 'target'> & {
    paneKey: string
    session: NativeChatLiveSession
    controller: Pick<
      StructuredController,
      | 'backgroundTasks'
      | 'stopBackgroundTask'
      | 'subagentRoster'
      | 'journalItems'
      | 'submissions'
      | 'latestTurn'
      | 'turnId'
    >
  }
): React.JSX.Element {
  const { controller } = props
  return (
    <NativeChatStructuredSessionStatus
      sessionId={props.sessionId}
      paneKey={props.paneKey}
      isVisible={props.isVisible}
      backgroundTasks={controller.backgroundTasks}
      stopBackgroundTask={controller.stopBackgroundTask}
      target={props.target}
      subagentRoster={controller.subagentRoster}
      transcript={{
        session: props.session,
        journalItems: controller.journalItems,
        journalSubmissions: controller.submissions,
        journalLatestTurn: controller.latestTurn
      }}
      refreshKey={controller.turnId}
    />
  )
}
