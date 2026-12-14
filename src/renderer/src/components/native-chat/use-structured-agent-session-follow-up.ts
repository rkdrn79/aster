import { useMemo } from 'react'
import type { StructuredAgentSessionHostCapabilityState } from '@/runtime/structured-agent-session-host-capability'
import { useHostStructuredAgent } from '@/runtime/use-host-structured-agent'
import type { AgentSessionQueuedMessage } from '../../../../shared/agent-session-wire'
import type { NativeChatFollowUpMode } from '../../../../shared/native-chat-follow-up-mode'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import { isStructuredAgentSessionCommandTurnId } from '../../../../shared/structured-agent-session-command-turn-identity'
import { pendingPromptsAllUnanswerableHere } from '../../../../shared/agent-session-approval-subject'
import { commandCardWaiting } from './structured-agent-session-queued-cards'
import type { StructuredPromptItem } from './structured-agent-session-message-projection'
import {
  structuredAgentSessionNewSendsQueue,
  structuredAgentSessionSteerBlock,
  type StructuredAgentSessionQueueDelivery
} from './structured-agent-session-queue-request'

/**
 * What a message sent while the agent works does: steered into the running turn where the agent
 * takes it and nothing holds the turn, else held as a queued card, as before steering was the
 * default. The setting can make queueing the default; the queue key asks for it per message.
 */
export function useStructuredAgentSessionFollowUp(input: {
  target: RuntimeClientTarget
  agent: string
  followUp: NativeChatFollowUpMode
  queueCapability: StructuredAgentSessionHostCapabilityState
  /** The prompts waiting on the person. */
  prompts: readonly StructuredPromptItem[]
  stopping: boolean
  transportState: {
    turnId: string | null
    queuedMessages: readonly AgentSessionQueuedMessage[] | null
    queueSendsNext: boolean
  }
}): {
  queue: StructuredAgentSessionQueueDelivery
  /** For the chat's controller: a send made now while the agent works is held as a queued card
   *  (`sendsQueue`) or goes into the running turn (`sendsSteer`); `queueKeyQueues`: the queue key
   *  can hold it as a card. */
  controls: { sendsQueue: boolean; sendsSteer: boolean; queueKeyQueues: boolean }
} {
  const { followUp, prompts, queueCapability, transportState } = input
  const { turnId } = transportState
  const steering = useHostStructuredAgent(input.target, input.agent)?.capabilities.steering
  // Every pending prompt is one this build cannot answer: the host's queue would hold a send
  // behind it for good, so the send must start a turn, after which the card's cancel works.
  const enabled = !pendingPromptsAllUnanswerableHere(prompts)
  const steerBlocked = structuredAgentSessionSteerBlock({
    steering,
    stopping: input.stopping,
    commandRunning: turnId !== null && isStructuredAgentSessionCommandTurnId(turnId),
    // A send after a command the queue will run goes behind it, even while sends steer.
    commandWaiting: commandCardWaiting(transportState.queuedMessages),
    promptPending: prompts.length > 0,
    queueSendsNext: transportState.queueSendsNext
  })
  const queue = useMemo(
    () => ({ capability: queueCapability, enabled, followUp, steerBlocked }),
    [enabled, followUp, queueCapability, steerBlocked]
  )
  const sendsQueue = structuredAgentSessionNewSendsQueue(queue)
  return {
    queue,
    controls: {
      sendsQueue,
      sendsSteer: !sendsQueue && steerBlocked === null,
      queueKeyQueues: queueCapability === 'supported' && enabled
    }
  }
}
