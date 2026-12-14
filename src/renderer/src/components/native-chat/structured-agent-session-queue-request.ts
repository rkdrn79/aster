import type { StructuredAgentSessionHostCapabilityState } from '@/runtime/structured-agent-session-host-capability'
import type { AgentSessionCapabilities } from '../../../../shared/agent-session-capabilities'
import type { NativeChatFollowUpMode } from '../../../../shared/native-chat-follow-up-mode'

/** Why a message sent now cannot go into the running turn, so it waits as a queued card instead:
 *  - `agent`: the agent holds mid-turn messages itself (`steering: 'queue'`), or its host has not
 *    said that it takes them;
 *  - `stopping`: the turn is being stopped, so a steer would be lost with it;
 *  - `command`: a command such as `/compact` runs, or waits in the queue ahead, and takes no input;
 *  - `prompt`: a card waits on the person, and the turn holds until it is answered;
 *  - `queueSendsNext`: the queue is about to send its next card, which a steer would jump. */
export type StructuredAgentSessionSteerBlock =
  | 'agent'
  | 'stopping'
  | 'command'
  | 'prompt'
  | 'queueSendsNext'

export type StructuredAgentSessionQueueDelivery = {
  capability: StructuredAgentSessionHostCapabilityState
  /** The host's queue may hold a send now. False while a pending prompt this build cannot answer
   *  would hold it there for good: the send must then go straight in. */
  enabled: boolean
  /** What Enter does while the agent works, by the chat-wide setting. Absent: steer. */
  followUp?: NativeChatFollowUpMode
  /** Why the running turn cannot take a steer now; absent when it can. */
  steerBlocked?: StructuredAgentSessionSteerBlock | null
}

/** The first reason, in the order the type lists them, that a send made now cannot steer. */
export function structuredAgentSessionSteerBlock(input: {
  steering: AgentSessionCapabilities['steering'] | undefined
  stopping: boolean
  commandRunning: boolean
  commandWaiting: boolean
  promptPending: boolean
  queueSendsNext: boolean
}): StructuredAgentSessionSteerBlock | null {
  if (input.steering !== 'inject') {
    return 'agent'
  }
  if (input.stopping) {
    return 'stopping'
  }
  if (input.commandRunning || input.commandWaiting) {
    return 'command'
  }
  if (input.promptPending) {
    return 'prompt'
  }
  return input.queueSendsNext ? 'queueSendsNext' : null
}

/** A slash command reaches a running turn as plain text, so it waits for a turn of its own. */
function isSlashCommandText(text: string): boolean {
  return text.trimStart().startsWith('/')
}

/**
 * How one send made now goes while the agent works: `queue` asks the host to hold it as a card
 * (`queue-if-active`); `direct` hands it over at once, which an agent that takes steering folds into
 * the running turn. A host that cannot queue, or a queue that could never send it, takes it direct
 * as before. `queue`: the person asked for the queue with the modifier key.
 */
export function structuredAgentSessionFollowUpRoute(
  queue: StructuredAgentSessionQueueDelivery,
  send: { text?: string; queue?: boolean } = {}
): 'direct' | 'queue' {
  if (queue.capability !== 'supported' || !queue.enabled) {
    return 'direct'
  }
  const queues =
    send.queue === true ||
    queue.followUp === 'queue' ||
    (queue.steerBlocked ?? null) !== null ||
    isSlashCommandText(send.text ?? '')
  return queues ? 'queue' : 'direct'
}

/** Whether a send made now asks to be queued, before its text or modifier is known. */
export function structuredAgentSessionNewSendsQueue(
  queue: StructuredAgentSessionQueueDelivery
): boolean {
  return structuredAgentSessionFollowUpRoute(queue) === 'queue'
}

/** Whether the host holds this send, images included, as a card while the agent works. */
export function structuredAgentSessionQueueRequest(
  queue: StructuredAgentSessionQueueDelivery,
  send?: { text?: string; queue?: boolean }
): 'queue-if-active' | undefined {
  return structuredAgentSessionFollowUpRoute(queue, send) === 'queue'
    ? 'queue-if-active'
    : undefined
}
