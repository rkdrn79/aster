import { EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { graphNodeStateLabel } from '@/features/research/research-graph-client'
import { phoneInboxDuration } from '../phone-inbox-duration'
import { formatResearchWaitSeconds } from '../../../../../shared/research/research-remote-run'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { PhoneInboxChatAction } from '../PhoneInboxChatAction'
import {
  PhoneInboxActionButton,
  PhoneInboxActions,
  PhoneInboxField,
  PhoneInboxRecordState
} from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'
import { loadInboxGraphNode } from './phone-inbox-sheet-records'

/**
 * A graph step that has not moved for over an hour. There is nothing to decide: the person can
 * ask the agent to look, or hide the note until the step changes.
 */
export function PhoneInboxGraphStuckSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadInboxGraphNode, api)
  if (record.status !== 'ready' || entry.item.kind !== 'graph-stuck') {
    return <PhoneInboxRecordState record={record} />
  }
  const { graph, node } = record.data
  const busy = decision.phase.name === 'busy'
  const duration = formatResearchWaitSeconds(entry.item.ref.stuckSeconds)
  // Why English: it goes to the agent as the person's message, as every card's prompt does.
  const prompt = [
    `A step of the research graph "${graph.name}" has not moved for ${duration}: ${node.id} (${node.state}).`,
    'Look at why it is stuck, and tell me what you find or what you need from me.'
  ].join('\n')

  return (
    <>
      <PhoneInboxField label={translate('web.phoneInbox.graph.stuckFor', 'Has not moved for')}>
        <span className="tabular-nums">
          {phoneInboxDuration(entry.item.ref.stuckSeconds * 1000)}
        </span>
      </PhoneInboxField>
      <p className="text-[13px] leading-snug text-muted-foreground">
        {translate('research.chatCards.graphNode.where', '{{node}} in “{{graph}}”', {
          node: node.id,
          graph: graph.name
        })}
        {` · ${graphNodeStateLabel(node.state)}`}
      </p>
      <PhoneInboxChatAction
        entry={entry}
        prompt={prompt}
        label={translate('web.phoneInbox.graph.askLook', 'Ask the agent to look')}
        busy={busy}
        api={api}
        variant="default"
      />
      <PhoneInboxActions busy={busy}>
        <PhoneInboxActionButton
          busy={busy}
          working={busy}
          onClick={() =>
            void decision.send({ type: 'dismiss' }, () =>
              translate('web.phoneInbox.hidden', 'Hidden until it changes')
            )
          }
        >
          <EyeOff aria-hidden />
          {translate('web.phoneInbox.dismiss', 'Dismiss')}
        </PhoneInboxActionButton>
      </PhoneInboxActions>
    </>
  )
}
