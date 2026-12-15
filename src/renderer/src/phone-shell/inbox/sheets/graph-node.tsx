import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Textarea } from '@/components/ui/textarea'
import { translate } from '@/i18n/i18n'
import { graphNodeStateLabel } from '@/features/research/research-graph-client'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import {
  PhoneInboxActionButton,
  PhoneInboxActions,
  PhoneInboxField,
  PhoneInboxRecordState
} from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'
import { PhoneInboxClampedText } from './phone-inbox-clamped-text'
import { loadInboxGraphNode } from './phone-inbox-sheet-records'

/**
 * A human step of a research graph: the person approves or declines it, and the host records that
 * as theirs. Approving starts what waits on it at the host's next pass.
 */
export function PhoneInboxGraphNodeSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadInboxGraphNode, api)
  const [note, setNote] = useState('')
  const [choice, setChoice] = useState<'approved' | 'rejected' | null>(null)
  if (record.status !== 'ready') {
    return <PhoneInboxRecordState record={record} />
  }
  const { graph, node, next } = record.data
  const busy = decision.phase.name === 'busy'
  const waiting = node.state === 'waiting_person'

  const answer = (value: 'approved' | 'rejected'): void => {
    setChoice(value)
    void decision.send({ type: 'graph-node', decision: value, note }, () =>
      value === 'approved'
        ? translate('research.chatCards.graphNode.approved', 'Approved {{node}} in “{{graph}}”', {
            node: node.id,
            graph: graph.name
          })
        : translate('research.chatCards.graphNode.declined', 'Declined {{node}} in “{{graph}}”', {
            node: node.id,
            graph: graph.name
          })
    )
  }

  return (
    <>
      <PhoneInboxField label={translate('web.phoneInbox.graph.asks', 'What it asks of you')}>
        <PhoneInboxClampedText text={node.prompt || node.id} />
      </PhoneInboxField>
      <p className="text-[13px] leading-snug text-muted-foreground">
        {translate('research.chatCards.graphNode.where', '{{node}} in “{{graph}}”', {
          node: node.id,
          graph: graph.name
        })}
        {next.length > 0
          ? ` · ${translate('research.chatCards.graphNode.next', 'then {{nodes}}', { nodes: next.join(', ') })}`
          : ''}
      </p>
      {waiting ? (
        <>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={translate('web.phoneInbox.graph.note', 'Note (optional)')}
            aria-label={translate('web.phoneInbox.graph.noteLabel', 'Note for the graph')}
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
              {translate('research.chatCards.graphNode.decline', 'Decline')}
            </PhoneInboxActionButton>
            <PhoneInboxActionButton
              busy={busy}
              working={busy && choice === 'approved'}
              variant="default"
              onClick={() => answer('approved')}
            >
              <Check aria-hidden />
              {translate('research.chatCards.graphNode.approve', 'Approve')}
            </PhoneInboxActionButton>
          </PhoneInboxActions>
        </>
      ) : (
        <p role="status" className="text-[13px] leading-snug text-muted-foreground">
          {translate('web.phoneInbox.graph.moved', 'This step is {{state}} now.', {
            state: graphNodeStateLabel(node.state).toLowerCase()
          })}
        </p>
      )}
    </>
  )
}
