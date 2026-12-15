import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import {
  placementCodeText,
  placementReceiptText
} from '@/features/research/chat-cards/research-chat-card-placement'
import {
  parseTimeLimitSeconds,
  REMOTE_RUN_APPROVAL_GPUS,
  REMOTE_RUN_APPROVAL_SECONDS,
  type ResearchPlacement
} from '../../../../../shared/research/research-remote-run'
import { phoneInboxDuration } from '../phone-inbox-duration'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import {
  PhoneInboxActionButton,
  PhoneInboxActions,
  PhoneInboxField,
  PhoneInboxRecordState,
  PhoneInboxWell
} from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'
import { loadInboxProposal } from './phone-inbox-sheet-records'

type PlacementServer = ResearchPlacement['servers'][number]

/** What a server has free, in the words the chat card uses: `4/8 GPUs free · 0 pending · starts now`. */
export function placementServerFigures(server: PlacementServer): string {
  if (server.state === 'unreachable') {
    return translate('research.chatCards.placement.notReachable', 'not reachable')
  }
  if (server.state === 'unsupported') {
    return translate('research.chatCards.placement.notSupported', 'not supported')
  }
  const free =
    server.gpusFree === null
      ? translate('research.chatCards.placement.gpusUnknown', 'GPUs unknown')
      : server.gpusTotal === null
        ? translate('research.chatCards.placement.gpusFreeOnly', '{{free}} GPUs free', {
            free: server.gpusFree
          })
        : translate('research.chatCards.placement.gpusFree', '{{free}}/{{total}} GPUs free', {
            free: server.gpusFree,
            total: server.gpusTotal
          })
  const pending =
    server.pendingJobs === null
      ? null
      : translate('research.chatCards.placement.pending', '{{jobs}} pending', {
          jobs: server.pendingJobs
        })
  const wait =
    server.waitSeconds === null
      ? null
      : server.waitSeconds > 0
        ? translate('research.chatCards.placement.wait', '~{{wait}} wait', {
            wait: phoneInboxDuration(server.waitSeconds * 1000)
          })
        : translate('research.chatCards.placement.startsNow', 'starts now')
  return [free, pending, wait].filter(Boolean).join(' · ')
}

/** `4 GPUs (limit 1) · 12h (limit 2h)`: only the limits this launch is over, in the UI language's units. */
function placementReasons(placement: ResearchPlacement): string {
  const seconds = parseTimeLimitSeconds(placement.timeLimit)
  return placement.reasons
    .map((reason) =>
      reason === 'gpus'
        ? translate('research.chatCards.placement.reasonGpus', '{{gpus}} GPUs (limit {{limit}})', {
            gpus: placement.gpus,
            limit: REMOTE_RUN_APPROVAL_GPUS
          })
        : translate('research.chatCards.placement.reasonTime', '{{time}} (limit {{limit}})', {
            time: seconds === null ? placement.timeLimit : phoneInboxDuration(seconds * 1000),
            limit: phoneInboxDuration(REMOTE_RUN_APPROVAL_SECONDS * 1000)
          })
    )
    .join(' · ')
}

function ServerRow({ server }: { server: PlacementServer }): React.JSX.Element {
  return (
    <li
      data-placement-server={server.name}
      data-chosen={server.chosen ? '' : undefined}
      className={cn('space-y-0.5 py-2', server.state !== 'ok' && 'text-muted-foreground')}
    >
      <p className="flex items-center gap-2 text-[15px] leading-snug">
        {server.chosen ? (
          <Check className="size-4 shrink-0" aria-hidden />
        ) : (
          <span className="size-4 shrink-0" aria-hidden />
        )}
        {server.chosen ? (
          <span className="sr-only">
            {translate('research.chatCards.placement.chosen', 'Chosen server')}
          </span>
        ) : null}
        <span className={cn('min-w-0 truncate', server.chosen && 'font-medium')}>
          {server.name}
        </span>
        {server.home ? (
          <span className="shrink-0 text-[13px] text-muted-foreground">
            {translate('research.chatCards.placement.home', 'current')}
          </span>
        ) : null}
      </p>
      <p className="pl-6 text-[13px] leading-snug tabular-nums text-muted-foreground">
        {placementServerFigures(server)}
      </p>
    </li>
  )
}

/**
 * A Run an agent wants to send to another server: the servers side by side, what ships, the
 * exact command, and Approve or Decline, bound to the proposal as listed.
 */
export function PhoneInboxPlacementSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadInboxProposal, api)
  const [choice, setChoice] = useState<'approved' | 'rejected' | null>(null)
  if (record.status !== 'ready') {
    return <PhoneInboxRecordState record={record} />
  }
  const proposal = record.data
  const { placement } = proposal
  const busy = decision.phase.name === 'busy'
  if (!placement || proposal.state !== 'pending') {
    return (
      <p role="status" className="text-[13px] leading-snug text-muted-foreground">
        {translate(
          'web.phoneInbox.placement.none',
          'This proposal no longer asks where to run. It was decided somewhere else, or its request changed.'
        )}
      </p>
    )
  }
  const reasons = placementReasons(placement)
  const code = placementCodeText(placement)
  const answer = (value: 'approved' | 'rejected'): void => {
    setChoice(value)
    void decision.send({ type: 'proposal', decision: value, note: null }, () =>
      placementReceiptText({ ...proposal, state: value }, placement.server)
    )
  }
  return (
    <>
      <div className="space-y-1">
        <p className="text-[15px] leading-snug">
          {translate('research.chatCards.placement.question', 'Run “{{title}}” on {{server}}?', {
            title: proposal.title,
            server: placement.server
          })}
        </p>
        {reasons ? (
          <p className="text-[13px] leading-snug text-muted-foreground tabular-nums">
            {translate('research.chatCards.placement.why', 'Needs your decision: {{reasons}}', {
              reasons
            })}
          </p>
        ) : null}
      </div>
      {placement.servers.length > 0 ? (
        <PhoneInboxWell className="px-3 py-1">
          <ul
            aria-label={translate('research.chatCards.placement.servers', 'Servers compared')}
            className="divide-y divide-border"
          >
            {placement.servers.map((server) => (
              <ServerRow key={server.name} server={server} />
            ))}
          </ul>
        </PhoneInboxWell>
      ) : null}
      {code ? (
        <PhoneInboxField label={translate('research.chatCards.placement.code', 'Code')}>
          {code}
        </PhoneInboxField>
      ) : null}
      {placement.data.length > 0 ? (
        <PhoneInboxField label={translate('research.chatCards.placement.data', 'Data')}>
          {placement.data.map((dataset, index) => (
            <span key={dataset.id} className={cn(!dataset.present && 'text-destructive')}>
              {index > 0 ? ', ' : null}
              {dataset.present
                ? translate('research.chatCards.placement.dataPresent', '{{id}} present', {
                    id: dataset.id
                  })
                : translate('research.chatCards.placement.dataMissing', '{{id}} missing', {
                    id: dataset.id
                  })}
            </span>
          ))}
        </PhoneInboxField>
      ) : null}
      <PhoneInboxWell className="scrollbar-sleek max-h-32 overflow-auto">
        <pre className="font-mono text-[13px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
          {proposal.command}
        </pre>
      </PhoneInboxWell>
      <PhoneInboxActions busy={busy}>
        <PhoneInboxActionButton
          busy={busy}
          working={busy && choice === 'rejected'}
          onClick={() => answer('rejected')}
        >
          <X aria-hidden />
          {translate('research.chatCards.placement.decline', 'Decline')}
        </PhoneInboxActionButton>
        <PhoneInboxActionButton
          busy={busy}
          working={busy && choice === 'approved'}
          variant="default"
          onClick={() => answer('approved')}
        >
          <Check aria-hidden />
          {translate('research.chatCards.placement.approve', 'Approve')}
        </PhoneInboxActionButton>
      </PhoneInboxActions>
    </>
  )
}
