import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { PhoneInboxActionButton, PhoneInboxActions, PhoneInboxField } from '../PhoneInboxSheetKit'

/**
 * A Run the desktop carried to another server: while the desktop is away its results wait, and
 * nothing is lost. There is nothing to decide, so the only answer is to hide the note.
 */
export function PhoneInboxRemoteRunPausedSheet({
  entry,
  decision
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const { item } = entry
  if (item.kind !== 'remote-run-paused') {
    return <span hidden />
  }
  const busy = decision.phase.name === 'busy'
  return (
    <>
      <p className="text-[15px] leading-snug">
        {translate(
          'web.phoneInbox.paused.summary',
          'This Run went to {{server}} through your Mac. Its results come back when your Mac reconnects, and nothing is lost.',
          { server: item.ref.server }
        )}
      </p>
      <PhoneInboxField label={translate('web.phoneInbox.paused.runLabel', 'Run')} mono>
        {item.ref.run}
      </PhoneInboxField>
      <PhoneInboxActions busy={busy}>
        <PhoneInboxActionButton
          busy={busy}
          working={busy}
          onClick={() =>
            void decision.send(
              { type: 'dismiss' },
              translate('web.phoneInbox.paused.dismissed', 'Hid the note about {{run}}', {
                run: item.ref.run
              })
            )
          }
        >
          {translate('web.phoneInbox.dismiss', 'Dismiss')}
        </PhoneInboxActionButton>
      </PhoneInboxActions>
    </>
  )
}
