import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { texNumberText } from '@/features/research/research-claims-summary'
import type { ResearchUnbackedNumbers } from '../../../../../shared/research/research-harness-results'
import { unbackedAskPrompt } from '../phone-inbox-agent-prompts'
import type { PhoneInboxHostApi } from '../phone-inbox-host-api'
import type { PhoneInboxEntry } from '../phone-inbox-model'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { PhoneInboxChatAction } from '../PhoneInboxChatAction'
import {
  PhoneInboxActionButton,
  PhoneInboxActions,
  PhoneInboxRecordState,
  PhoneInboxWell
} from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'

const SHOWN = 5

async function loadNumbers(
  api: PhoneInboxHostApi,
  entry: PhoneInboxEntry
): Promise<ResearchUnbackedNumbers['unbacked'] | null> {
  const { item } = entry
  const scan = await api.call<ResearchUnbackedNumbers>(entry.hostId, 'researchClaims.scan', {
    worktree: `id:${item.worktreeId}`
  })
  const file = item.kind === 'claim-unbacked' ? item.ref.file : null
  const numbers = scan.unbacked.filter((number) => number.file === file)
  return numbers.length > 0 ? numbers : null
}

/** Result numbers in one paper file that no claim backs: ask the agent to back them, or leave them. */
export function PhoneInboxClaimUnbackedSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadNumbers, api)
  const busy = decision.phase.name === 'busy'
  if (record.status !== 'ready') {
    return <PhoneInboxRecordState record={record} />
  }
  const numbers = record.data
  const count = numbers.length
  return (
    <>
      <p className="text-[15px] leading-snug tabular-nums">
        {translate(
          'research.chatCards.unbacked.summary',
          '{{count}} result numbers in the paper are not tied to a Run',
          { count, defaultValue_one: '{{count}} result number in the paper is not tied to a Run' }
        )}
      </p>
      <PhoneInboxWell>
        <ul className="space-y-2">
          {numbers.slice(0, SHOWN).map((number) => (
            <li
              key={`${number.file}:${number.line}:${number.text}`}
              className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 text-[13px]"
            >
              <span className="font-mono tabular-nums">{texNumberText(number.text)}</span>
              <span className="truncate text-muted-foreground">
                {texNumberText(number.context)}
              </span>
            </li>
          ))}
        </ul>
        {count > SHOWN ? (
          <p className="mt-2 text-[13px] text-muted-foreground tabular-nums">
            {translate('research.chatCards.unbacked.more', 'and {{count}} more', {
              count: count - SHOWN
            })}
          </p>
        ) : null}
      </PhoneInboxWell>
      <div className="space-y-3">
        <PhoneInboxChatAction
          entry={entry}
          api={api}
          busy={busy}
          variant="default"
          prompt={unbackedAskPrompt(numbers)}
          label={translate('research.chatCards.unbacked.ask', 'Ask the agent to back them')}
        />
        <PhoneInboxActions busy={busy}>
          <PhoneInboxActionButton
            busy={busy}
            working={busy}
            onClick={() =>
              void decision.send(
                { type: 'dismiss' },
                translate(
                  'research.chatCards.unbacked.left',
                  'Left {{count}} numbers in the paper without a claim',
                  { count, defaultValue_one: 'Left {{count}} number in the paper without a claim' }
                )
              )
            }
          >
            {translate('research.chatCards.unbacked.leave', 'Not now')}
          </PhoneInboxActionButton>
        </PhoneInboxActions>
      </div>
    </>
  )
}
