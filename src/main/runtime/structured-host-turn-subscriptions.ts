import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import type { StructuredAttentionMobileDelivery } from './structured-agent-session-mobile-attention'
import { installStructuredModelFallback } from './structured-model-fallback-install'

/**
 * What the host does on its own when a turn settles. Each lives exactly as long as the host:
 * teardown drops the host and its subscribers together.
 */
export function installStructuredHostTurnSubscriptions(
  host: StructuredAgentSessionHost,
  attentionDelivery: StructuredAttentionMobileDelivery | undefined
): void {
  // Aster moves a routed worker down its model chain when the provider refuses the model.
  installStructuredModelFallback(host)
  if (!attentionDelivery) {
    return
  }
  host.subscribeTurnCompletions({
    id: 'host-attention-delivery',
    includePrompts: true,
    emit: (event) => {
      if (event.type === 'end') {
        return
      }
      const sessionId =
        event.type === 'prompt' ? event.prompt.sessionId : event.completion.sessionId
      attentionDelivery.deliver(event, host.readStatusSummary(sessionId))
    },
    onState: attentionDelivery.reconcile
  })
}
