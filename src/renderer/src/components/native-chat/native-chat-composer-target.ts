import { translate } from '@/i18n/i18n'
import {
  NATIVE_CHAT_COMPOSER_PLACEHOLDER,
  NATIVE_CHAT_TURN_STATUS_COPY
} from '../../../../shared/native-chat-turn-status'
import { isRemoteRuntimePtyId } from '../../../../shared/remote-runtime-pty-id'

export type NativeChatResolvedTarget = {
  ptyId: string
}

/** Upper bound for clipboard text pulled into the composer via Cmd/Ctrl+V, so a
 *  pathological clipboard can't stall the round-trip. */
export const NATIVE_CHAT_CONTEXT_PASTE_MAX_BYTES = 16 * 1024 * 1024

/** How a message sent while the chat reads Stopping goes out: as a queued card, or sent for the
 *  host to hold until the stop lands. */
export type NativeChatAfterStopSend = 'queue' | 'send'

/** What Enter does with a message while the agent works: steered into the running turn, with the
 *  queue one modifier away where the host queues (`steer-or-queue`), or held as a card (`queue`). */
export type NativeChatWorkingSend = 'steer-or-queue' | 'steer' | 'queue'

/** The queue modifier as the platform writes it. */
export function nativeChatQueueKeys(mac: boolean): string {
  return mac ? '⌥↩' : 'Alt+Enter'
}

export function nativeChatComposerPlaceholder(
  hasPty: boolean,
  canSend: boolean,
  afterStop?: NativeChatAfterStopSend,
  whileWorking?: { send: NativeChatWorkingSend; mac: boolean }
): string {
  if (!hasPty) {
    return translate(
      'components.native-chat.composer.noPty',
      'No live terminal — toggle back to reconnect.'
    )
  }
  if (!canSend) {
    return translate('components.native-chat.composer.locked', 'Input is held by another device.')
  }
  if (afterStop === 'queue') {
    return translate(
      'components.native-chat.status.queueAfterStop',
      NATIVE_CHAT_TURN_STATUS_COPY.queueAfterStop
    )
  }
  if (afterStop === 'send') {
    return translate(
      'components.native-chat.status.sendAfterStop',
      NATIVE_CHAT_TURN_STATUS_COPY.sendAfterStop
    )
  }
  if (whileWorking?.send === 'steer-or-queue') {
    return translate(
      'components.native-chat.status.steerOrQueue',
      NATIVE_CHAT_TURN_STATUS_COPY.steerOrQueue,
      { keys: nativeChatQueueKeys(whileWorking.mac) }
    )
  }
  if (whileWorking?.send === 'steer') {
    return translate('components.native-chat.status.steer', NATIVE_CHAT_TURN_STATUS_COPY.steer)
  }
  if (whileWorking?.send === 'queue') {
    return translate(
      'components.native-chat.status.queueAfterTurn',
      NATIVE_CHAT_TURN_STATUS_COPY.queueAfterTurn
    )
  }
  return translate('components.native-chat.composer.placeholder', NATIVE_CHAT_COMPOSER_PLACEHOLDER)
}

export function nativeChatComposerTargetIsRemote(ptyId: string | null): boolean {
  return ptyId !== null && isRemoteRuntimePtyId(ptyId)
}

export function nativeChatLocalAttachmentUnsupportedNotice(): string {
  return translate(
    'components.native-chat.composer.localAttachmentUnsupported',
    'Local attachments are not available for remote sessions.'
  )
}

export { formatNativeChatFileReference } from '../../../../shared/agent-image-paste'
