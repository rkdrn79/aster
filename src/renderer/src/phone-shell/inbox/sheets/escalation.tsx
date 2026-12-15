import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { escalationReplyPrompt } from '../phone-inbox-agent-prompts'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { PhoneInboxChatAction } from '../PhoneInboxChatAction'
import { PhoneInboxActionButton, PhoneInboxActions, PhoneInboxField } from '../PhoneInboxSheetKit'

/**
 * A hook stopped an agent: it repeated a failing step, or hit a step that is blocked. The notice
 * names the rule that fired, never what the agent said. The person replies in the agent's chat, or
 * lets the notice go.
 */
export function PhoneInboxEscalationSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const { item } = entry
  if (item.kind !== 'escalation') {
    return <span hidden />
  }
  const busy = decision.phase.name === 'busy'
  return (
    <>
      <p className="text-[15px] leading-snug">
        {translate(
          'web.phoneInbox.escalation.summary',
          'The agent repeated a failing step or hit a blocked one, and stopped to ask for you'
        )}
      </p>
      {item.ref.rule ? (
        <PhoneInboxField
          label={translate('web.phoneInbox.escalation.rule', 'Rule that fired')}
          mono
        >
          {item.ref.rule}
        </PhoneInboxField>
      ) : null}
      <div className="space-y-3">
        <PhoneInboxChatAction
          entry={entry}
          api={api}
          busy={busy}
          variant="default"
          prompt={escalationReplyPrompt(item.ref.rule)}
          label={translate('web.phoneInbox.escalation.reply', 'Reply in the chat')}
        />
        <PhoneInboxActions busy={busy}>
          <PhoneInboxActionButton
            busy={busy}
            working={busy}
            onClick={() =>
              void decision.send(
                { type: 'dismiss' },
                translate('web.phoneInbox.escalation.dismissed', 'Dismissed the agent’s notice')
              )
            }
          >
            {translate('web.phoneInbox.dismiss', 'Dismiss')}
          </PhoneInboxActionButton>
        </PhoneInboxActions>
      </div>
    </>
  )
}
