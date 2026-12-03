import type {
  ResearchTokenUsage,
  ResearchTokenUsageDay
} from '../../../../shared/research/research-token-usage-api'
import { cn } from '@/lib/utils'
import { ResearchComputeProjectDot } from './ResearchComputeProjectDot'
import type { ResearchHomeProject } from './research-home-projects'
import { INSET_WELL, RAISED_CARD, REVEAL } from './research-surface-classes'
import type { ProjectTokenRead } from './research-token-usage-read'
import {
  formatBytes,
  formatCount,
  formatShare,
  formatTokens,
  shownSteps,
  TOKEN_STEP_FILLS,
  TOKEN_STEP_HINTS,
  TOKEN_STEP_LABELS
} from './research-token-usage-format'

const EXPERIMENTS_SHOWN = 8
const SESSIONS_SHOWN = 5
const NUMBER = 'font-mono tabular-nums'
const CELL = 'px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap'

function WhereItWent({ usage }: { usage: ResearchTokenUsage }): React.JSX.Element {
  const steps = shownSteps(usage.steps)
  const total = usage.totals.cacheRead
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Where cache reads went: each call re-reads its context, charged to the step right before it
      </p>
      <div
        className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded"
        role="img"
        aria-label={steps
          .map((step) => `${TOKEN_STEP_LABELS[step.kind]} ${formatShare(step.cacheRead, total)}`)
          .join(', ')}
      >
        {steps.map((step) => (
          <span
            key={step.kind}
            title={`${TOKEN_STEP_LABELS[step.kind]}: ${formatShare(step.cacheRead, total)}, ${formatTokens(step.cacheRead)} over ${formatCount(step.calls)} calls`}
            className={cn(
              'h-full min-w-0.5 transition-[flex-grow] duration-(--duration-base) ease-out-quint',
              TOKEN_STEP_FILLS[step.kind]
            )}
            style={{ flexGrow: Math.max(step.cacheRead, 1) }}
          />
        ))}
      </div>
      <ul className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        {steps.map((step) => (
          <li
            key={step.kind}
            className="flex items-center gap-2"
            title={TOKEN_STEP_HINTS[step.kind]}
          >
            <span
              aria-hidden
              className={cn('size-2 shrink-0 rounded-sm', TOKEN_STEP_FILLS[step.kind])}
            />
            <span className="min-w-0 flex-1 truncate">{TOKEN_STEP_LABELS[step.kind]}</span>
            <span className={cn(NUMBER, 'w-10 text-right text-muted-foreground')}>
              {formatShare(step.cacheRead, total)}
            </span>
            <span className={cn(NUMBER, 'w-14 text-right')}>{formatTokens(step.cacheRead)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function DailyBars({ days }: { days: readonly ResearchTokenUsageDay[] }): React.JSX.Element {
  const peak = Math.max(1, ...days.map((day) => day.cacheRead))
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">Cache read per day, last 14 days</p>
      <div className="flex h-10 items-end gap-0.5" role="list" aria-label="Cache read per day">
        {days.map((day) => (
          <span
            key={day.day}
            role="listitem"
            title={`${day.day}: ${formatTokens(day.cacheRead)} cache read, ${formatCount(day.calls)} calls`}
            aria-label={`${day.day}: ${formatTokens(day.cacheRead)}`}
            className="flex h-full flex-1 items-end"
          >
            <span
              className={cn(
                'w-full rounded-t-[3px]',
                day.cacheRead > 0 ? 'bg-foreground/45' : 'bg-foreground/8'
              )}
              style={{ height: `${Math.max(4, (day.cacheRead / peak) * 100)}%` }}
            />
          </span>
        ))}
      </div>
    </div>
  )
}

function Experiments({ usage }: { usage: ResearchTokenUsage }): React.JSX.Element | null {
  const rows = usage.experiments.slice(0, EXPERIMENTS_SHOWN)
  if (!rows.length && !usage.unattributed.calls) {
    return null
  }
  const hidden = usage.experiments.length - rows.length + usage.omitted.experiments
  return (
    <table className="w-full text-left text-xs">
      <thead className="text-muted-foreground">
        <tr>
          <th className="py-1.5 pr-2 font-normal">Experiment</th>
          <th className="px-2 py-1.5 text-right font-normal">Runs</th>
          <th className="px-2 py-1.5 text-right font-normal">Sessions</th>
          <th className="px-2 py-1.5 text-right font-normal">Cache read</th>
          <th className="py-1.5 pl-2 text-right font-normal">Output</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.slug}>
            <td className="max-w-0 truncate py-1.5 pr-2" title={row.slug}>
              {row.name}
            </td>
            <td className={CELL}>{formatCount(row.runs)}</td>
            <td className={CELL}>{formatCount(row.sessions)}</td>
            <td className={CELL}>{formatTokens(row.cacheRead)}</td>
            <td className={cn(CELL, 'pr-0')}>{formatTokens(row.output)}</td>
          </tr>
        ))}
        {usage.unattributed.calls ? (
          <tr className="text-muted-foreground">
            <td className="py-1.5 pr-2" title="Sessions that launched no Run of this project">
              No Run
            </td>
            <td className={CELL}>–</td>
            <td className={CELL}>{formatCount(usage.unattributed.sessions)}</td>
            <td className={CELL}>{formatTokens(usage.unattributed.cacheRead)}</td>
            <td className={cn(CELL, 'pr-0')}>{formatTokens(usage.unattributed.output)}</td>
          </tr>
        ) : null}
      </tbody>
      {hidden > 0 ? (
        <caption className="caption-bottom pt-1 text-left text-muted-foreground">
          {hidden} more in <span className="font-mono">aster research tokens --json</span>
        </caption>
      ) : null}
    </table>
  )
}

function TopSessions({ usage }: { usage: ResearchTokenUsage }): React.JSX.Element | null {
  const rows = usage.sessions.slice(0, SESSIONS_SHOWN)
  if (!rows.length) {
    return null
  }
  return (
    <table className="w-full text-left text-xs">
      <thead className="text-muted-foreground">
        <tr>
          <th className="py-1.5 pr-2 font-normal">Top sessions</th>
          <th className="px-2 py-1.5 text-right font-normal">Calls</th>
          <th className="px-2 py-1.5 text-right font-normal">Largest context</th>
          <th className="px-2 py-1.5 text-right font-normal">Compactions</th>
          <th className="py-1.5 pl-2 text-right font-normal">Cache read</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((session) => (
          <tr key={session.id}>
            <td
              className="max-w-0 truncate py-1.5 pr-2"
              title={[session.id, session.model, session.run].filter(Boolean).join(' · ')}
            >
              {session.prompt ?? <span className="font-mono">{session.id.slice(0, 8)}</span>}
            </td>
            <td className={CELL}>{formatCount(session.calls)}</td>
            <td className={CELL}>{formatTokens(session.maxContext)}</td>
            <td className={CELL}>{formatCount(session.compactions)}</td>
            <td className={cn(CELL, 'pr-0')}>{formatTokens(session.cacheRead)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function UsageBody({ usage }: { usage: ResearchTokenUsage }): React.JSX.Element {
  const { totals, rereads } = usage
  if (!totals.calls) {
    return (
      <p className="px-4 pb-4 text-xs text-muted-foreground">
        No calls in this period. Choose All to see older sessions.
      </p>
    )
  }
  const notes = [
    `Subagents ${formatShare(totals.subagentCacheRead, totals.cacheRead)} of cache read`,
    `${formatCount(totals.polls)} job polls`,
    `${formatCount(totals.compactions)} compactions`,
    `largest context ${formatTokens(totals.maxContext)}`,
    `${formatTokens(totals.cacheWriteAfterIdle)} cache rewritten after 5+ idle minutes`,
    rereads.files
      ? `${formatShare(rereads.chars, rereads.readChars)} of file text read was a file read 3+ times`
      : null
  ].filter(Boolean)
  return (
    <div className={cn(REVEAL, 'space-y-4 px-4 pb-4')}>
      <WhereItWent usage={usage} />
      <p className="text-xs text-muted-foreground">{notes.join(' · ')}</p>
      <DailyBars days={usage.days} />
      <div className={cn(INSET_WELL, 'space-y-3 px-3 py-2')}>
        <Experiments usage={usage} />
        <TopSessions usage={usage} />
      </div>
    </div>
  )
}

export function ResearchTokenUsageProject({
  project,
  read
}: {
  project: ResearchHomeProject
  read: ProjectTokenRead | undefined
}): React.JSX.Element {
  const usage =
    read?.status === 'ready' && read.result.usage.status === 'present'
      ? read.result.usage.value
      : null
  return (
    <section
      className={cn(RAISED_CARD, 'overflow-hidden')}
      aria-label={`${project.name} token use`}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-4 pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <ResearchComputeProjectDot color={project.badgeColor} />
          <h3 className="truncate text-sm font-medium">{project.name}</h3>
        </div>
        {usage ? (
          <p className="text-xs text-muted-foreground">
            <span className={cn(NUMBER, 'text-foreground')}>
              {formatTokens(usage.totals.cacheRead)}
            </span>{' '}
            cache read · <span className={NUMBER}>{formatTokens(usage.totals.cacheWrite)}</span>{' '}
            cache write · <span className={NUMBER}>{formatTokens(usage.totals.output)}</span> output
            · <span className={NUMBER}>{formatCount(usage.totals.calls)}</span> calls ·{' '}
            <span className={NUMBER}>{formatCount(usage.totals.sessions)}</span> sessions
          </p>
        ) : null}
      </header>
      {!read || read.status === 'loading' ? (
        <p role="status" className="px-4 pb-4 text-xs text-muted-foreground">
          Reading session transcripts…
        </p>
      ) : read.status === 'error' ? (
        <p role="alert" className="px-4 pb-4 text-xs text-destructive">
          {read.message}
        </p>
      ) : read.status === 'unsupported' ? (
        <p className="px-4 pb-4 text-xs text-muted-foreground">{read.message}</p>
      ) : read.result.usage.status === 'absent' ? (
        <p className="px-4 pb-4 text-xs text-muted-foreground">
          No Claude Code sessions have run in this project folder on its host yet.
        </p>
      ) : read.result.usage.status !== 'present' ? (
        <p role="alert" className="px-4 pb-4 text-xs text-destructive">
          {read.result.usage.status === 'unreadable'
            ? read.result.usage.reason
            : 'Token use was not read.'}
        </p>
      ) : (
        <>
          <UsageBody usage={read.result.usage.value} />
          {read.result.usage.value.complete ? null : (
            <p className="px-4 pb-4 text-xs text-muted-foreground">
              Still reading transcripts, {formatBytes(read.result.usage.value.pendingBytes)} left.
              Refresh to continue.
            </p>
          )}
        </>
      )}
    </section>
  )
}
