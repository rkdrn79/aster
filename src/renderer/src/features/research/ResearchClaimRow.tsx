import { useState } from 'react'
import { Copy, FlaskConical, MessageSquareText, PencilLine, TextCursorInput } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type {
  ResearchClaimAudit,
  ResearchClaimStatus
} from '../../../../shared/research/research-harness-results'
import {
  claimEvidenceText,
  claimEvidenceValue,
  claimNeedsAttention,
  claimProblemText,
  claimStatusLabel
} from './research-claims-summary'
import { claimTextUpdate } from './research-claims-text-update'
import { EvidenceChip } from './EvidenceChip'
import { copyTextWithToast } from './research-save-to-computer'

/** Resolves to an error message, or null when the action went through. */
export type ClaimAction = (claim: ResearchClaimAudit) => Promise<string | null>

const STATUS_DOT: Record<ResearchClaimStatus, string> = {
  verified: 'bg-status-success',
  mismatch: 'bg-status-warning',
  'missing-evidence': 'bg-status-warning',
  stale: 'bg-muted-foreground/50'
}

function ClaimStatus({ status }: { status: ResearchClaimStatus }): React.JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-2 rounded-sm bg-muted px-2 text-2xs font-medium',
        claimNeedsAttention(status) ? 'text-foreground' : 'text-muted-foreground'
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', STATUS_DOT[status])} />
      {claimStatusLabel(status)}
    </span>
  )
}

/** `run · metric (split) · value`, the value set as a traced figure. */
function ClaimEvidenceLine({
  evidence
}: {
  evidence: ResearchClaimAudit['evidence'][number]
}): React.JSX.Element {
  const metric = evidence.split ? `${evidence.metric} (${evidence.split})` : evidence.metric
  const value = claimEvidenceValue(evidence)
  return (
    <>
      {[evidence.run, metric].filter(Boolean).join(' · ')}
      {value ? (
        <>
          {' · '}
          {/* The signature: a figure traced to its Run (surfaces.css → traced-number). */}
          <span className="traced-number text-foreground">{value}</span>
        </>
      ) : null}
    </>
  )
}

function ClaimActions({
  claim,
  onUpdateText,
  onAskAgent,
  onDone
}: {
  claim: ResearchClaimAudit
  onUpdateText?: ClaimAction
  onAskAgent?: ClaimAction
  onDone: () => void
}): React.JSX.Element | null {
  const [busy, setBusy] = useState<'update' | 'ask' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const update = onUpdateText ? claimTextUpdate(claim) : null
  if (claim.status !== 'mismatch' || (!update && !onAskAgent)) {
    return null
  }
  async function run(kind: 'update' | 'ask', action: ClaimAction): Promise<void> {
    setBusy(kind)
    setMessage(null)
    const error = await action(claim)
    setBusy(null)
    setMessage(error)
    if (!error) {
      onDone()
    }
  }
  return (
    <div className="space-y-1 px-3 pb-2">
      <div className="flex flex-wrap gap-1">
        {update && onUpdateText ? (
          <Button
            size="xs"
            variant="outline"
            disabled={busy !== null}
            title={translate(
              'research.claims.updateTitle',
              "Write {{value}} into the paper and record it as the claim's value",
              { value: update.label }
            )}
            onClick={() => void run('update', onUpdateText)}
          >
            <PencilLine aria-hidden />
            {busy === 'update'
              ? translate('research.claims.updating', 'Updating…')
              : translate('research.claims.updateText', 'Update text to {{value}}', {
                  value: update.label
                })}
          </Button>
        ) : null}
        {onAskAgent ? (
          <Button
            size="xs"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => void run('ask', onAskAgent)}
          >
            <MessageSquareText aria-hidden />
            {busy === 'ask'
              ? translate('research.claims.sending', 'Sending…')
              : translate('research.claims.askAgent', 'Ask Writing agent')}
          </Button>
        ) : null}
      </div>
      {message ? (
        <p role="alert" className="text-xs text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  )
}

export function ClaimRow({
  claim,
  onOpen,
  onOpenRun,
  onUpdateText,
  onAskAgent,
  onDone
}: {
  claim: ResearchClaimAudit
  onOpen: (file: string, line: number) => void
  onOpenRun?: (runReference: string) => void
  onUpdateText?: ClaimAction
  onAskAgent?: ClaimAction
  onDone: () => void
}): React.JSX.Element {
  const location = claim.location
  const attention = claimNeedsAttention(claim.status)
  const problem = claimProblemText(claim)
  const runReference = claim.evidence.find((evidence) => evidence.run)?.run ?? null
  return (
    <li
      className={cn(
        'rounded-lg transition-colors duration-(--duration-fast)',
        claim.status === 'mismatch' && 'bg-status-warning-background'
      )}
    >
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <button
            type="button"
            disabled={!location}
            title={
              location ? translate('research.claims.showInTex', 'Show in TeX source') : undefined
            }
            className="w-full space-y-2 rounded-lg px-3 py-3 text-left hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:hover:bg-transparent"
            onClick={() => location && onOpen(location.file, location.line ?? 1)}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <ClaimStatus status={claim.status} />
              <EvidenceChip phase="Claim" stage={claim.stage} />
            </div>
            <p className="line-clamp-3 text-[13px] leading-snug">{claim.text}</p>
            {claim.evidence.map((evidence, index) => (
              <p
                key={`${evidence.run}:${evidence.metric}:${index}`}
                className="truncate text-xs text-muted-foreground"
              >
                {evidence.role === 'supporting'
                  ? `${translate('research.claims.supporting', 'Supporting')}: `
                  : ''}
                <ClaimEvidenceLine evidence={evidence} />
              </p>
            ))}
            {problem ? (
              <p className={cn('text-xs', attention ? 'text-foreground' : 'text-muted-foreground')}>
                {problem}
              </p>
            ) : null}
          </button>
        </ContextMenuTrigger>
        <ContextMenuContent className="min-w-52">
          <ContextMenuItem
            disabled={!location}
            onSelect={() => location && onOpen(location.file, location.line ?? 1)}
          >
            <TextCursorInput aria-hidden />
            {translate('research.claims.showInTex', 'Show in TeX source')}
          </ContextMenuItem>
          {runReference && onOpenRun ? (
            <ContextMenuItem onSelect={() => onOpenRun(runReference)}>
              <FlaskConical aria-hidden />
              {translate('research.claims.openRun', 'Open the Run')}
            </ContextMenuItem>
          ) : null}
          <ContextMenuSeparator />
          <ContextMenuItem
            onSelect={() =>
              void copyTextWithToast(claim.text, translate('research.claims.theText', 'claim'))
            }
          >
            <Copy aria-hidden />
            {translate('research.claims.copyText', 'Copy claim text')}
          </ContextMenuItem>
          {claim.evidence.length ? (
            <ContextMenuItem
              onSelect={() =>
                void copyTextWithToast(
                  claim.evidence.map(claimEvidenceText).join('\n'),
                  translate('research.claims.theEvidence', 'evidence')
                )
              }
            >
              <Copy aria-hidden />
              {translate('research.claims.copyEvidence', 'Copy evidence')}
            </ContextMenuItem>
          ) : null}
          {runReference ? (
            <ContextMenuItem
              onSelect={() =>
                void copyTextWithToast(
                  runReference,
                  translate('research.claims.theRunId', 'Run id')
                )
              }
            >
              <Copy aria-hidden />
              {translate('research.claims.copyRunId', 'Copy Run id')}
            </ContextMenuItem>
          ) : null}
        </ContextMenuContent>
      </ContextMenu>
      <ClaimActions
        claim={claim}
        onUpdateText={onUpdateText}
        onAskAgent={onAskAgent}
        onDone={onDone}
      />
    </li>
  )
}
