import { translate } from '@/i18n/i18n'
import {
  formatAgentSessionHandoffTokens,
  readAgentSessionHandoffRow
} from '../../../../shared/agent-session-handoff'

/** "162k → 2.4k tokens" on a handoff's divider: the old session's context, then the seed's. */
export function nativeChatHandoffSizes(mark: unknown): string | null {
  const handoff = readAgentSessionHandoffRow(mark)
  if (!handoff) {
    return null
  }
  const after = formatAgentSessionHandoffTokens(handoff.seedTokens)
  return handoff.beforeTokens === null
    ? translate('components.native-chat.notices.handedOffSeedOnly', '{{after}} tokens', { after })
    : translate('components.native-chat.notices.handedOffSizes', '{{before}} → {{after}} tokens', {
        before: formatAgentSessionHandoffTokens(handoff.beforeTokens),
        after
      })
}
