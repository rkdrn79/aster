import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Textarea } from '@/components/ui/textarea'
import { translate } from '@/i18n/i18n'
import { proposalReceiptText } from '@/features/research/chat-cards/research-chat-card-proposal'
import type { ResearchProposal } from '../../../../../shared/research/research-proposals'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import {
  PhoneInboxActionButton,
  PhoneInboxActions,
  PhoneInboxField,
  PhoneInboxRecordState,
  PhoneInboxWell
} from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'
import { PhoneInboxClampedText } from './phone-inbox-clamped-text'
import { loadInboxProposal } from './phone-inbox-sheet-records'

/** The words for how a proposal ended, for the note that it was decided somewhere else. */
export function proposalStateLabel(state: ResearchProposal['state']): string {
  switch (state) {
    case 'approved':
      return translate('web.phoneInbox.proposal.approved', 'approved')
    case 'rejected':
      return translate('web.phoneInbox.proposal.rejected', 'rejected')
    case 'launched':
      return translate('web.phoneInbox.proposal.launched', 'launched')
    case 'pending':
      return translate('web.phoneInbox.proposal.pending', 'pending')
  }
}

/** A Run an agent proposes: why, the exact command, and Approve or Reject with an optional note. */
export function PhoneInboxProposalSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadInboxProposal, api)
  const [note, setNote] = useState('')
  const [choice, setChoice] = useState<'approved' | 'rejected' | null>(null)
  if (record.status !== 'ready') {
    return <PhoneInboxRecordState record={record} />
  }
  const proposal = record.data
  const busy = decision.phase.name === 'busy'
  const based = [...proposal.findings, ...proposal.runs]
  const configChanges = Object.entries(proposal.configChanges ?? {})

  const answer = (value: 'approved' | 'rejected'): void => {
    setChoice(value)
    void decision.send({ type: 'proposal', decision: value, note }, () =>
      proposalReceiptText({ ...proposal, state: value })
    )
  }

  return (
    <>
      <PhoneInboxField label={translate('web.phoneInbox.proposal.why', 'Why')}>
        <PhoneInboxClampedText text={proposal.rationale} />
      </PhoneInboxField>
      {based.length > 0 ? (
        <PhoneInboxField label={translate('web.phoneInbox.proposal.basedOn', 'Based on')}>
          {based.join(', ')}
        </PhoneInboxField>
      ) : null}
      <PhoneInboxField label={translate('web.phoneInbox.proposal.runs', 'What it runs')}>
        <PhoneInboxWell className="scrollbar-sleek max-h-40 overflow-auto">
          <pre className="font-mono text-[13px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
            {proposal.command}
          </pre>
          {configChanges.length > 0 ? (
            <pre className="mt-2 border-t border-border pt-2 font-mono text-[13px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
              {configChanges.map(([key, value]) => `${key} = ${JSON.stringify(value)}`).join('\n')}
            </pre>
          ) : null}
        </PhoneInboxWell>
      </PhoneInboxField>
      {proposal.state === 'pending' ? (
        <>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={translate('web.phoneInbox.proposal.note', 'Note for the agent (optional)')}
            aria-label={translate('web.phoneInbox.proposal.noteLabel', 'Note for the agent')}
            rows={1}
            className="min-h-11"
          />
          <PhoneInboxActions busy={busy}>
            <PhoneInboxActionButton
              busy={busy}
              working={busy && choice === 'rejected'}
              onClick={() => answer('rejected')}
            >
              <X aria-hidden />
              {translate('research.memory.reject', 'Reject')}
            </PhoneInboxActionButton>
            <PhoneInboxActionButton
              busy={busy}
              working={busy && choice === 'approved'}
              variant="default"
              onClick={() => answer('approved')}
            >
              <Check aria-hidden />
              {translate('research.memory.approve', 'Approve')}
            </PhoneInboxActionButton>
          </PhoneInboxActions>
        </>
      ) : (
        <p role="status" className="text-[13px] leading-snug text-muted-foreground">
          {translate(
            'web.phoneInbox.proposal.decided',
            'This proposal was already {{state}} somewhere else.',
            { state: proposalStateLabel(proposal.state) }
          )}
        </p>
      )}
    </>
  )
}
