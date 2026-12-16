import { MessageSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { translate } from '@/i18n/i18n'
import {
  researchWatchParkedRefusalText,
  researchWatchParkedSummary
} from '@/features/research/research-watch-parked-copy'
import { RESEARCH_WATCH_PARKED_REFUSALS } from '../../../../../shared/research/research-watch-parked'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { PhoneInboxActionButton, PhoneInboxActions } from '../PhoneInboxSheetKit'

const refusedAnswer = z.object({
  ok: z.literal(false),
  reason: z.enum(RESEARCH_WATCH_PARKED_REFUSALS)
})

/** The line the sheet leaves: what happened, or why nothing did. */
function reopenReceipt(result: unknown): string {
  const refused = refusedAnswer.safeParse(result)
  return refused.success
    ? researchWatchParkedRefusalText(refused.data.reason)
    : translate(
        'research.chatCards.watchParked.reopened',
        'Reopened the closed chat and sent its results there'
      )
}

/**
 * Results a chat waited on arrived after its tab was closed, so the server kept them. From the
 * phone the person reopens that chat (it comes back on every paired screen) and the results go
 * there; letting another chat take over is the card in that chat on the desktop.
 */
export function PhoneInboxWatchParkedSheet({
  entry,
  decision
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const { item } = entry
  if (item.kind !== 'watch-parked') {
    return <span hidden />
  }
  const busy = decision.phase.name === 'busy'
  return (
    <>
      <p className="text-[15px] leading-snug">
        {researchWatchParkedSummary({
          chat: item.ref.chat,
          jobs: item.ref.jobs,
          runs: item.ref.runs
        })}
      </p>
      <p className="text-[13px] leading-snug text-muted-foreground">
        {translate(
          'web.phoneInbox.watchParked.hint',
          'Reopening brings the chat back and sends the results there. To have another chat take over, use the card in that chat on the desktop.'
        )}
      </p>
      <div className="space-y-3">
        <PhoneInboxActions busy={busy}>
          <PhoneInboxActionButton
            variant="default"
            busy={busy}
            working={busy}
            onClick={() => void decision.send({ type: 'watch-reopen' }, reopenReceipt)}
          >
            <MessageSquare aria-hidden />
            {translate('research.chatCards.watchParked.reopen', 'Reopen the closed chat and send')}
          </PhoneInboxActionButton>
        </PhoneInboxActions>
        <PhoneInboxActions busy={busy}>
          <PhoneInboxActionButton
            variant="ghost"
            busy={busy}
            onClick={() =>
              void decision.send(
                { type: 'dismiss' },
                translate(
                  'research.chatCards.watchParked.dismissed',
                  'Dismissed the results kept for a closed chat'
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
