import { TriangleAlert } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { ResearchMemoryRecord } from '../../../../shared/research/research-memory'
import { memoryScopeLabel, memorySourceLabel, memoryTypeLabel } from './research-memory-labels'

/** The one line that says what a record is and where it came from. */
export function ResearchMemoryMeta({
  record,
  extra
}: {
  record: ResearchMemoryRecord
  extra?: string | null
}): React.JSX.Element {
  // Why: a fact about one Run that came from that Run says it once.
  const sameRun =
    record.scope.kind === 'run' &&
    record.source.kind === 'run' &&
    record.scope.ref === record.source.ref
  const parts = [
    memoryTypeLabel(record.type),
    memoryScopeLabel(record.scope),
    ...(sameRun ? [] : [memorySourceLabel(record.source)]),
    ...(extra ? [extra] : [])
  ]
  return <p className="truncate text-xs text-muted-foreground">{parts.join(' · ')}</p>
}

/** Why the person should look twice before approving; empty when nothing is wrong. */
export function ResearchMemoryFlags({
  record
}: {
  record: ResearchMemoryRecord
}): React.JSX.Element | null {
  if (!record.flags.includes('run_not_verified')) {
    return null
  }
  return (
    <p className="flex items-center gap-1.5 text-xs text-status-warning">
      <TriangleAlert className="size-3 shrink-0" aria-hidden />
      {translate('research.memory.flag.runNotVerified', 'The Run behind this is not verified yet')}
    </p>
  )
}
