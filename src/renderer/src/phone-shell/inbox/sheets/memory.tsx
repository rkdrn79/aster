import { useState } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import {
  memoryReasonLabel,
  memoryReceiptText,
  memoryScopeLabel,
  memorySourceLabel,
  memoryTypeLabel,
  RESEARCH_MEMORY_REASONS
} from '@/features/research/research-memory-labels'
import { ResearchMemoryFlags } from '@/features/research/research-memory-record-view'
import type { ResearchMemoryReason } from '../../../../../shared/research/research-memory'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import {
  PhoneInboxActionButton,
  PhoneInboxActions,
  PhoneInboxRecordState
} from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'
import { loadInboxMemory } from './phone-inbox-sheet-records'

type Choosing = 'deferred' | 'rejected'

/** "Remember this?": approve it, or defer or reject it with a reason from the closed set. */
export function PhoneInboxMemorySheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadInboxMemory, api)
  const [choosing, setChoosing] = useState<Choosing | null>(null)
  if (record.status !== 'ready') {
    return <PhoneInboxRecordState record={record} />
  }
  const { record: memory, replaced } = record.data
  const busy = decision.phase.name === 'busy'
  const meta = [
    memoryTypeLabel(memory.type),
    memoryScopeLabel(memory.scope),
    memorySourceLabel(memory.source)
  ].join(' · ')

  const send = (value: 'approved' | 'rejected' | 'deferred', reason: ResearchMemoryReason | null) =>
    void decision.send({ type: 'memory', decision: value, reason }, () =>
      memoryReceiptText(memory, value)
    )

  if (choosing) {
    return (
      <div className="space-y-2" role="group" aria-label={choosingHeading(choosing)}>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-lg"
            className="size-11 shrink-0"
            aria-label={translate('web.phoneInbox.back', 'Back')}
            disabled={busy}
            onClick={() => setChoosing(null)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <p className="text-[15px] font-medium">{choosingHeading(choosing)}</p>
        </div>
        <ul className="space-y-2">
          {RESEARCH_MEMORY_REASONS.map((reason) => (
            <li key={reason}>
              <Button
                variant="outline"
                className="h-11 w-full justify-start"
                disabled={busy}
                onClick={() => send(choosing, reason)}
              >
                {memoryReasonLabel(reason)}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  return (
    <>
      <p className="text-[15px] leading-snug break-words">{memory.summary}</p>
      <p className="text-[13px] leading-snug text-muted-foreground">{meta}</p>
      {replaced ? (
        <p className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">
          {translate('research.chatCards.memory.replaces', 'Replaces: {{summary}}', {
            summary: replaced.summary
          })}
        </p>
      ) : null}
      <ResearchMemoryFlags record={memory} />
      <PhoneInboxActions busy={busy}>
        <PhoneInboxActionButton busy={busy} onClick={() => setChoosing('deferred')}>
          {translate('research.memory.defer', 'Defer')}
        </PhoneInboxActionButton>
        <PhoneInboxActionButton busy={busy} onClick={() => setChoosing('rejected')}>
          {translate('research.memory.reject', 'Reject')}
        </PhoneInboxActionButton>
        <PhoneInboxActionButton
          busy={busy}
          working={busy}
          variant="default"
          onClick={() => send('approved', null)}
        >
          <Check aria-hidden />
          {translate('research.memory.approve', 'Approve')}
        </PhoneInboxActionButton>
      </PhoneInboxActions>
    </>
  )
}

function choosingHeading(choosing: Choosing): string {
  return choosing === 'deferred'
    ? translate('research.memory.deferWhy', 'Why defer?')
    : translate('research.memory.rejectWhy', 'Why reject?')
}
