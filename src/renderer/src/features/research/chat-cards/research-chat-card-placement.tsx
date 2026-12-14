import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SecuritySurface } from '@/components/ui/security-surface'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchProposal } from '../../../../../shared/research/research-proposals'
import {
  REMOTE_RUN_APPROVAL_GPUS,
  REMOTE_RUN_APPROVAL_SECONDS,
  formatResearchWaitSeconds,
  parseTimeLimitSeconds,
  type ResearchPlacement
} from '../../../../../shared/research/research-remote-run'
import { useResearchProposalDecisions } from '../research-proposal-list-state'
import { INSET_WELL, RAISED_CARD } from '../research-surface-classes'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import type { ResearchChatCardProps } from './research-chat-card-types'

type PlacementServer = ResearchPlacement['servers'][number]

/** "Approved running “Rerun with seed 2” on Beta", from the decision the page's call recorded. */
export function placementReceiptText(proposal: ResearchProposal, server: string): string {
  return proposal.state === 'rejected' || proposal.decision?.decision === 'rejected'
    ? translate(
        'research.chatCards.placement.declined',
        'Declined running “{{title}}” on {{server}}',
        { title: proposal.title, server }
      )
    : translate(
        'research.chatCards.placement.approved',
        'Approved running “{{title}}” on {{server}}',
        { title: proposal.title, server }
      )
}

/** `2 GPUs (limit 1) · 4 h (limit 2 h)`: only the limits this launch is over. */
export function placementReasonsText(placement: ResearchPlacement): string {
  const seconds = parseTimeLimitSeconds(placement.timeLimit)
  return placement.reasons
    .map((reason) =>
      reason === 'gpus'
        ? translate('research.chatCards.placement.reasonGpus', '{{gpus}} GPUs (limit {{limit}})', {
            gpus: placement.gpus,
            limit: REMOTE_RUN_APPROVAL_GPUS
          })
        : translate('research.chatCards.placement.reasonTime', '{{time}} (limit {{limit}})', {
            time: seconds === null ? placement.timeLimit : formatResearchWaitSeconds(seconds),
            limit: formatResearchWaitSeconds(REMOTE_RUN_APPROVAL_SECONDS)
          })
    )
    .join(' · ')
}

/** `commit abc1234, clean`, or the commit with the uncommitted changes that ship beside it. */
export function placementCodeText(placement: ResearchPlacement): string | null {
  const commit = placement.commit.slice(0, 7)
  if (!commit) {
    return placement.dirty
      ? translate(
          'research.chatCards.placement.codeDirtyNoCommit',
          'uncommitted changes shipped as a patch'
        )
      : null
  }
  return placement.dirty
    ? translate(
        'research.chatCards.placement.codeDirty',
        'commit {{commit}} + uncommitted changes shipped as a patch',
        { commit }
      )
    : translate('research.chatCards.placement.codeClean', 'commit {{commit}}, clean', { commit })
}

function serverFigures(server: PlacementServer): string {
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
            wait: formatResearchWaitSeconds(server.waitSeconds)
          })
        : translate('research.chatCards.placement.startsNow', 'starts now')
  return [free, pending, wait].filter(Boolean).join(' · ')
}

/** One server of the comparison: its name (the chosen one marked) and what it has free. */
function PlacementServerRow({ server }: { server: PlacementServer }): React.JSX.Element {
  const reachable = server.state === 'ok'
  return (
    <li
      data-placement-server={server.name}
      data-chosen={server.chosen ? '' : undefined}
      className={cn(
        // Why wraps: in a narrow chat column the figures drop under the server name.
        'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1 text-xs',
        !reachable && 'text-muted-foreground'
      )}
    >
      <span className="flex min-w-0 items-baseline gap-1.5">
        {server.chosen ? (
          <Check className="size-3.5 shrink-0 self-center" strokeWidth={1.5} aria-hidden />
        ) : (
          <span className="size-3.5 shrink-0" aria-hidden />
        )}
        {server.chosen ? (
          <span className="sr-only">
            {translate('research.chatCards.placement.chosen', 'Chosen server')}
          </span>
        ) : null}
        <span className={cn('truncate', server.chosen && 'font-medium')}>{server.name}</span>
        {server.home ? (
          <span className="shrink-0 text-muted-foreground">
            {translate('research.chatCards.placement.home', 'current')}
          </span>
        ) : null}
      </span>
      <span className="ml-auto min-w-0 text-right tabular-nums text-muted-foreground">
        {serverFigures(server)}
      </span>
    </li>
  )
}

function PlacementFact({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <p className="flex items-baseline gap-2 text-xs">
      <span className="w-10 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </p>
  )
}

/**
 * A Run an agent wants to send to another server, because the one it is on is short of GPUs, and
 * the launch is over a limit: the servers side by side, what ships, the exact command, and
 * Approve or Decline. It is a proposal in the harness's ledger, so deciding goes through the call
 * the Experiment page makes, which also tells the agent.
 */
export function ResearchChatPlacementCard({
  card,
  decided
}: ResearchChatCardProps<'placement'>): React.JSX.Element {
  const { proposal, experiment, placement } = card.data
  const decisions = useResearchProposalDecisions(experiment, (next) =>
    decided(placementReceiptText(next, placement.server))
  )
  const busy = decisions.busyId !== null
  const error = decisions.errors[proposal.id]
  const reasons = placementReasonsText(placement)
  const code = placementCodeText(placement)
  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.placement.label', 'Run placement')}
      at={card.at}
    >
      <SecuritySurface>
        <div className={cn(RAISED_CARD, 'space-y-3 px-4 py-3')}>
          <div className="space-y-0.5">
            <p className="text-[13px] leading-snug">
              {translate(
                'research.chatCards.placement.question',
                'Run “{{title}}” on {{server}}?',
                {
                  title: proposal.title,
                  server: placement.server
                }
              )}
            </p>
            {reasons ? (
              <p className="text-xs text-muted-foreground">
                {translate('research.chatCards.placement.why', 'Needs your decision: {{reasons}}', {
                  reasons
                })}
              </p>
            ) : null}
          </div>
          {placement.servers.length > 0 ? (
            <ul
              aria-label={translate('research.chatCards.placement.servers', 'Servers compared')}
              className={cn(INSET_WELL, 'px-3 py-1.5')}
            >
              {placement.servers.map((server) => (
                <PlacementServerRow key={server.name} server={server} />
              ))}
            </ul>
          ) : null}
          <div className="space-y-1">
            {code ? (
              <PlacementFact label={translate('research.chatCards.placement.code', 'Code')}>
                {code}
              </PlacementFact>
            ) : null}
            {placement.data.length > 0 ? (
              <PlacementFact label={translate('research.chatCards.placement.data', 'Data')}>
                {placement.data.map((dataset, index) => (
                  <span key={dataset.id}>
                    {index > 0 ? ', ' : null}
                    <span className={cn(!dataset.present && 'text-destructive')}>
                      {dataset.present
                        ? translate('research.chatCards.placement.dataPresent', '{{id}} present', {
                            id: dataset.id
                          })
                        : translate('research.chatCards.placement.dataMissing', '{{id}} missing', {
                            id: dataset.id
                          })}
                    </span>
                  </span>
                ))}
              </PlacementFact>
            ) : null}
          </div>
          <pre
            className={cn(
              INSET_WELL,
              'scrollbar-sleek max-h-28 overflow-auto whitespace-pre-wrap break-all px-3 py-2 font-mono text-2xs'
            )}
          >
            {proposal.command}
          </pre>
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-1" aria-busy={busy}>
            <Button
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => decisions.decide(proposal, 'rejected', '')}
            >
              {translate('research.chatCards.placement.decline', 'Decline')}
            </Button>
            <Button
              size="xs"
              disabled={busy}
              onClick={() => decisions.decide(proposal, 'approved', '')}
            >
              <Check aria-hidden />
              {translate('research.chatCards.placement.approve', 'Approve')}
            </Button>
          </div>
        </div>
      </SecuritySurface>
    </ResearchChatCardFrame>
  )
}
