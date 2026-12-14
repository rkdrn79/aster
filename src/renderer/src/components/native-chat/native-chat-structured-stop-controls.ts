import { agentStopDisplayStatus } from '../../../../shared/agent-stop-display-status'
import type { useStructuredAgentSession } from './use-structured-agent-session'
import type { NativeChatAfterStopSend, NativeChatWorkingSend } from './native-chat-composer-target'

type StopController = Pick<
  ReturnType<typeof useStructuredAgentSession>,
  | 'canStop'
  | 'stopPressed'
  | 'stop'
  | 'queuedMessages'
  | 'sendsQueue'
  | 'queueSendsNext'
  | 'sendsSteer'
  | 'queueKeyQueues'
  | 'backgroundTasks'
  | 'stopBackgroundTask'
>

/** What Enter does with a message while the agent works, as the placeholder says it. */
function workingSend(controller: StopController): NativeChatWorkingSend | undefined {
  if (controller.sendsQueue) {
    return 'queue'
  }
  if (!controller.sendsSteer) {
    return undefined
  }
  return controller.queueKeyQueues ? 'steer-or-queue' : 'steer'
}

/** Background work a Stop leaves running that the host can stop: the stop menu offers ending it
 *  with the turn. */
function stopsBackgroundToo(controller: StopController): boolean {
  const { backgroundTasks } = controller
  return (
    backgroundTasks.tasks.length > 0 &&
    (backgroundTasks.supportsStop || backgroundTasks.offersStopAll)
  )
}

/**
 * The chat pane's Stop state. It reads "Stopping…" from the host's word, bridged by this client's
 * own press until its Stop event lands. Only that press in flight holds Stop, since a repeat is how
 * a stuck stop escalates. While it reads Stopping nothing steers into the turn: a message sent then
 * runs after it. Stop ends only the turn; its menu offers stopping the background tasks too.
 */
export function nativeChatStructuredStopControls(
  controller: StopController,
  hostStopping: boolean
): {
  stopping: boolean
  composer: {
    isWorking: boolean
    isStopping: boolean
    onStop: (() => void) | undefined
    steerQueued: (() => boolean) | undefined
    afterStop: NativeChatAfterStopSend | undefined
    whileWorking: NativeChatWorkingSend | undefined
    onStopWithBackground: (() => void) | undefined
  }
} {
  const stopping =
    agentStopDisplayStatus({
      working: controller.canStop,
      hostStopping,
      stopPressed: controller.stopPressed
    }) === 'stopping'
  const stopInFlight = controller.canStop && controller.stopPressed
  return {
    stopping,
    composer: {
      // Stop is offered whenever the chat looks busy, live only once a turn can be stopped.
      isWorking: controller.canStop || controller.queueSendsNext,
      isStopping: stopInFlight,
      onStop: controller.canStop ? () => void (stopInFlight || controller.stop()) : undefined,
      steerQueued: stopping ? undefined : controller.queuedMessages.steerNewest,
      afterStop: stopping ? (controller.sendsQueue ? 'queue' : 'send') : undefined,
      whileWorking: stopping ? undefined : workingSend(controller),
      onStopWithBackground:
        controller.canStop && !stopInFlight && stopsBackgroundToo(controller)
          ? () => void controller.stop().then(() => controller.stopBackgroundTask())
          : undefined
    }
  }
}
