import { Button } from '@/components/ui/button'
import { HostListOverflowNote } from '@/components/host-picker/HostListOverflowNote'
import { HostListSearchField } from '@/components/host-picker/HostListSearchField'
import { useBoundedHostRows } from '@/components/host-picker/use-bounded-host-rows'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type {
  ResearchComputeServerRow,
  ResearchComputeServerState
} from './research-compute-servers'
import { RAISED_CARD } from './research-surface-classes'

const STATE_TONE: Record<ResearchComputeServerState, 'ok' | 'warning' | 'idle'> = {
  'not-read': 'idle',
  waiting: 'idle',
  reading: 'idle',
  reachable: 'ok',
  'not-connected': 'idle',
  unreachable: 'warning',
  unsupported: 'warning'
}

function stateText(state: ResearchComputeServerState): string {
  switch (state) {
    case 'not-read':
      return translate('research.compute.servers.notRead', 'Not checked')
    case 'waiting':
      return translate('research.compute.servers.waiting', 'Waiting')
    case 'reading':
      return translate('research.compute.servers.reading', 'Checking…')
    case 'reachable':
      return translate('research.compute.servers.reachable', 'Reachable')
    case 'not-connected':
      return translate('research.compute.servers.notConnected', 'Not connected')
    case 'unreachable':
      return translate('research.compute.servers.unreachable', 'Not reachable')
    case 'unsupported':
      return translate('research.compute.servers.unsupported', 'Unsupported host')
  }
}

/** `4/8 GPUs free · 5 pending`: what a Run could use there now, and who is ahead of it. */
function gpuText(row: ResearchComputeServerRow): string | null {
  if (row.state !== 'reachable') {
    return null
  }
  if (!row.gpus) {
    return translate('research.compute.servers.noGpus', 'No GPUs found')
  }
  const free = translate('research.compute.servers.gpusFree', '{{free}}/{{total}} GPUs free', {
    free: row.gpus.free,
    total: row.gpus.total
  })
  const pending =
    row.gpus.pendingJobs === null
      ? null
      : translate('research.compute.servers.pending', '{{jobs}} pending', {
          jobs: row.gpus.pendingJobs
        })
  return [free, pending].filter(Boolean).join(' · ')
}

function ServerRow({
  row,
  onCheck
}: {
  row: ResearchComputeServerRow
  onCheck: (targetId: string) => void
}): React.JSX.Element {
  const tone = STATE_TONE[row.state]
  const gpus = gpuText(row)
  return (
    <li data-compute-server={row.targetId} className="flex items-start gap-3 py-2.5 text-xs">
      <span
        aria-hidden
        className={cn(
          'mt-1 size-2 shrink-0 rounded-full bg-muted-foreground/40',
          tone === 'ok' && 'bg-status-success',
          tone === 'warning' && 'bg-status-warning'
        )}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 truncate text-[13px] font-medium">{row.label}</span>
          <span className="shrink-0 text-muted-foreground" title={row.message ?? undefined}>
            {stateText(row.state)}
          </span>
        </div>
        {row.remoteRuns > 0 ? (
          <p className="text-muted-foreground">
            {translate('research.compute.servers.runsHere', 'Runs on this server: {{runs}}', {
              runs: row.remoteRuns
            })}
          </p>
        ) : null}
      </div>
      {gpus ? <span className="shrink-0 tabular-nums text-muted-foreground">{gpus}</span> : null}
      {row.state === 'not-read' ? (
        <Button
          size="xs"
          variant="outline"
          aria-label={translate('research.compute.servers.checkLabel', 'Check {{server}}', {
            server: row.label
          })}
          onClick={() => onCheck(row.targetId)}
        >
          {translate('research.compute.servers.check', 'Check')}
        </Button>
      ) : null}
    </li>
  )
}

/**
 * Every SSH server registered in Aster, not only the ones linked to a project or given a GPU
 * limit: whether it can be reached, how many GPUs are free, and how many of the person's Runs
 * were sent there. A server this page does not read yet says so and can be checked in one click.
 */
export function ResearchComputeServerList({
  rows,
  onCheck
}: {
  rows: readonly ResearchComputeServerRow[]
  onCheck: (targetId: string) => void
}): React.JSX.Element | null {
  // Why bounded: a generated ~/.ssh/config can register thousands; read ones stay pinned.
  const bounded = useBoundedHostRows(
    rows.map((row) => ({ ...row, id: row.targetId })),
    new Set(rows.filter((row) => row.read).map((row) => row.targetId))
  )
  if (!rows.length) {
    return null
  }
  return (
    <section
      className="space-y-2"
      aria-label={translate('research.compute.servers.title', 'Servers')}
    >
      <div className="flex items-baseline gap-2">
        <h2 className="text-[15px] font-medium">
          {translate('research.compute.servers.title', 'Servers')}
        </h2>
        <span className="text-xs tabular-nums text-muted-foreground">{rows.length}</span>
      </div>
      <div className={cn(RAISED_CARD, 'px-4')}>
        {bounded.searchable ? (
          <div className="pt-2">
            <HostListSearchField value={bounded.query} onChange={bounded.setQuery} />
          </div>
        ) : null}
        <ul>
          {bounded.shown.map((row) => (
            <ServerRow key={row.targetId} row={row} onCheck={onCheck} />
          ))}
        </ul>
        <HostListOverflowNote hiddenCount={bounded.hiddenCount} />
      </div>
    </section>
  )
}
