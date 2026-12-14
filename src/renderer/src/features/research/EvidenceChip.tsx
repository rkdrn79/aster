import { cn } from '@/lib/utils'
import { evidenceChipFacts, type EvidenceDot } from './research-evidence-chip-text'

const DOT: Record<EvidenceDot, string> = {
  hollow: 'border border-muted-foreground/60',
  partial: 'bg-muted-foreground/60',
  top: 'bg-status-success',
  bad: 'bg-destructive',
  warn: 'bg-status-warning'
}

/**
 * What a Run or claim has actually proved, as a state dot and `Run · reported` (plan 4.6-1). The
 * stage comes from the project's records, never from an agent's words. Nothing is drawn without
 * one: an older harness sends none, and a chip that guessed would be worse than no chip.
 */
export function EvidenceChip({
  phase,
  stage,
  className
}: {
  phase: string
  stage: string | null | undefined
  className?: string
}): React.JSX.Element | null {
  if (stage === null || stage === undefined) {
    return null
  }
  const facts = evidenceChipFacts(phase, stage)
  if (!facts) {
    return null
  }
  return (
    <span
      data-evidence-chip={facts.stage}
      title={facts.title}
      aria-label={facts.title}
      role="img"
      className={cn(
        'inline-flex min-w-0 shrink-0 items-center gap-1.5 text-3xs font-normal text-muted-foreground',
        className
      )}
    >
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[facts.dot])} />
      <span aria-hidden className="truncate">
        {facts.text}
      </span>
    </span>
  )
}
