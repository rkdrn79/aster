import { useNow } from '@/hooks/use-now'
import { cn } from '@/lib/utils'
import { EvidenceChip } from './EvidenceChip'
import {
  researchRunRemoteTail,
  researchRunRemoteWaiting,
  researchRunRemoteWaitingLabel
} from './research-run-remote-text'
import {
  researchRunStatusSummary,
  type ResearchRunStatusFacts,
  type ResearchRunStatusTone
} from './research-run-status-label'

const TONE_DOT: Record<ResearchRunStatusTone, string | null> = {
  running: 'bg-status-success',
  succeeded: 'bg-muted-foreground/50',
  failed: 'bg-destructive',
  cancelled: 'bg-muted-foreground/30',
  stalled: 'bg-status-warning',
  unknown: null
}

/**
 * A Run's status as a dot and a few words; a running Run's elapsed time keeps counting. A Run sent
 * to another server adds where: `· on Beta`, and until it starts there, says it is on its way.
 */
export function ResearchRunStatusLine({
  facts,
  className
}: {
  facts: ResearchRunStatusFacts
  className?: string
}): React.JSX.Element {
  const now = useNow(10_000, facts.state === 'running')
  const remote = facts.remote ?? null
  // Why not the state: a Run that is still being sent or queued is not running yet, whatever
  // run.json says about the job it will become.
  const waiting =
    remote !== null &&
    researchRunRemoteWaiting(remote) &&
    (facts.state === 'running' || facts.state === 'unknown')
  const { label, tone } = waiting
    ? { label: researchRunRemoteWaitingLabel(remote), tone: 'unknown' as const }
    : researchRunStatusSummary(facts, now)
  const dot = TONE_DOT[tone]
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      {dot ? <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dot)} /> : null}
      <span className="truncate">{label}</span>
      {remote && !waiting ? (
        <>
          <span aria-hidden>·</span>
          <span className="truncate">{researchRunRemoteTail(remote)}</span>
        </>
      ) : null}
      <EvidenceChip phase="Run" stage={facts.stage} />
    </span>
  )
}
