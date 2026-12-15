import { RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { watchCheckPrompt } from '@/features/research/chat-cards/research-chat-card-watch'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { PhoneInboxChatAction } from '../PhoneInboxChatAction'
import { PhoneInboxActionButton, PhoneInboxActions, PhoneInboxField } from '../PhoneInboxSheetKit'

/**
 * A watch fired but its agent was never woken, so nothing is looking at the Run. The host can send
 * the wake-up again; or the person asks the agent to check once; or lets it go.
 */
export function PhoneInboxWatchFailureSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const { item } = entry
  if (item.kind !== 'watch-failure') {
    return <span hidden />
  }
  const busy = decision.phase.name === 'busy'
  const run = item.ref.run ?? item.ref.watch
  return (
    <>
      <p className="text-[15px] leading-snug">
        {translate(
          'web.phoneInbox.watch.summary',
          'The watch on {{run}} fired, but its wake-up never reached the agent, so nothing is looking at the Run',
          { run }
        )}
      </p>
      <PhoneInboxField label={translate('web.phoneInbox.watch.idLabel', 'Watch')} mono>
        {item.ref.watch}
      </PhoneInboxField>
      <div className="space-y-3">
        <PhoneInboxActions busy={busy}>
          <PhoneInboxActionButton
            variant="default"
            busy={busy}
            working={busy}
            onClick={() =>
              void decision.send(
                { type: 'watch-wake' },
                translate(
                  'web.phoneInbox.watch.sent',
                  'Asked the server to wake the agent for {{run}} again',
                  {
                    run
                  }
                )
              )
            }
          >
            <RotateCw aria-hidden />
            {translate('web.phoneInbox.watch.sendAgain', 'Send it again')}
          </PhoneInboxActionButton>
        </PhoneInboxActions>
        <PhoneInboxChatAction
          entry={entry}
          api={api}
          busy={busy}
          prompt={watchCheckPrompt(run, item.ref.watch, [])}
          label={translate('research.chatCards.watch.ask', 'Ask the agent to check')}
        />
        <PhoneInboxActions busy={busy}>
          <PhoneInboxActionButton
            variant="ghost"
            busy={busy}
            onClick={() =>
              void decision.send(
                { type: 'dismiss' },
                translate(
                  'research.chatCards.watch.dismissed',
                  'Dismissed the missed wake-up for {{run}}',
                  { run }
                )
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
