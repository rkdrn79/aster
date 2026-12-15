import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchLoopLedger } from '../../../../shared/research/research-harness-results'
import { researchLoopProgress, type ResearchLoopProgress } from './research-loop-format'
import { researchRelativeTime } from './research-relative-time'

const COLLAPSED_ENTRIES = 8

/** A step's kind, localized when rendered; an unknown kind shows as written. */
function loopEntryLabel(kind: string): string {
  switch (kind) {
    case 'objective':
      return translate('research.notebook.loop.entry.objective', 'Objective')
    case 'hypothesis':
      return translate('research.notebook.loop.entry.hypothesis', 'Hypothesis')
    case 'run':
      return translate('research.notebook.loop.entry.run', 'Run')
    case 'result':
      return translate('research.notebook.loop.entry.result', 'Result')
    case 'decision':
      return translate('research.notebook.loop.entry.decision', 'Decision')
    case 'checkpoint':
      return translate('research.notebook.loop.entry.checkpoint', 'Checkpoint')
    default:
      return kind
  }
}

function hoursText(value: number): string {
  return value < 10 ? String(Math.round(value * 10) / 10) : String(Math.round(value))
}

/** `4 of 12 loop runs · 1.2 of 8 h`; either half is dropped when the loop sets no such limit. */
function loopBudgetText(
  budget: NonNullable<ResearchLoopLedger['budget']>,
  hoursElapsed: number
): string {
  const runs =
    budget.maxRuns !== null
      ? translate('research.notebook.loop.runsOf', '{{used}} of {{max}} loop runs', {
          used: budget.runsUsed,
          max: budget.maxRuns
        })
      : translate('research.notebook.loop.runs', '{{count}} loop runs', {
          count: budget.runsUsed,
          defaultValue_one: '{{count}} loop run'
        })
  const time =
    budget.maxHours !== null
      ? translate('research.notebook.loop.hoursOf', '{{elapsed}} of {{max}} h', {
          elapsed: hoursText(hoursElapsed),
          max: hoursText(budget.maxHours)
        })
      : translate('research.notebook.loop.hours', '{{elapsed}} h', {
          elapsed: hoursText(hoursElapsed)
        })
  return `${runs} · ${time}`
}

/** `loss (val) · lower is better`, or null when the objective names no metric. */
function loopMetricText(ledger: ResearchLoopLedger): string | null {
  const data = ledger.objective?.data
  if (!data?.metric) {
    return null
  }
  const metric = data.split ? `${data.metric} (${data.split})` : data.metric
  const direction =
    data.direction === 'minimize'
      ? translate('research.notebook.loop.lowerIsBetter', 'lower is better')
      : data.direction === 'maximize'
        ? translate('research.notebook.loop.higherIsBetter', 'higher is better')
        : null
  const parallel =
    data.maxParallel && data.maxParallel > 1
      ? translate('research.notebook.loop.upTo', 'up to {{max}} at once', { max: data.maxParallel })
      : null
  return [metric, direction, parallel].filter(Boolean).join(' · ')
}

function LoopState({ progress }: { progress: ResearchLoopProgress }): React.JSX.Element | null {
  const label = progress.overBudget
    ? translate('research.notebook.loop.overBudget', 'Over budget')
    : progress.phase === 'waiting'
      ? translate('research.notebook.loop.waiting', 'Waiting on you')
      : progress.phase === 'ended'
        ? translate('research.notebook.loop.ended', 'Ended')
        : progress.budgetUsed
          ? translate('research.notebook.loop.budgetUsed', 'Budget used')
          : null
  if (!label) {
    return null
  }
  const when =
    progress.phase !== 'active' && progress.stoppedAt
      ? researchRelativeTime(progress.stoppedAt)
      : null
  return (
    <span className="inline-flex items-center gap-2 font-medium text-foreground">
      <span
        aria-hidden
        className={cn(
          'size-1.5 rounded-full',
          progress.overBudget || progress.phase === 'waiting' || progress.budgetUsed
            ? 'bg-status-warning'
            : 'bg-muted-foreground/50'
        )}
      />
      {label}
      {when ? <span className="font-normal text-muted-foreground">{when}</span> : null}
    </span>
  )
}

/** An Experiment's autonomous loop: what it optimizes, how much budget is left, and its steps. */
export function ResearchLoopSummary({
  ledger,
  running
}: {
  ledger: ResearchLoopLedger
  /** A Run of the Experiment is running, so a quiet ledger still means the loop is working. */
  running: boolean
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const progress = researchLoopProgress(ledger, { running })
  // Why: the current objective already heads the card.
  const timeline = ledger.entries.filter((entry) => entry.id !== ledger.objective?.id).toReversed()
  const shown = expanded ? timeline : timeline.slice(0, COLLAPSED_ENTRIES)
  const metric = loopMetricText(ledger)
  const budget = ledger.budget

  return (
    <section
      aria-label={translate('research.notebook.loop.label', 'Research loop')}
      className="space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="text-xs font-medium text-muted-foreground">
          {translate('research.notebook.loop.label', 'Research loop')}
        </h2>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {budget ? loopBudgetText(budget, progress.hoursElapsed ?? budget.hoursElapsed) : null}
          <LoopState progress={progress} />
        </span>
      </div>
      {ledger.objective ? (
        <div className="space-y-0.5">
          <p className="text-sm font-medium">{ledger.objective.text}</p>
          {metric ? <p className="text-xs text-muted-foreground">{metric}</p> : null}
        </div>
      ) : null}
      {ledger.openHypotheses.length ? (
        <div className="space-y-1">
          <h3 className="text-xs font-medium">
            {translate('research.notebook.loop.openHypotheses', 'Open hypotheses')}
          </h3>
          <ul className="space-y-0.5 text-xs text-muted-foreground">
            {ledger.openHypotheses.map((item) => (
              <li key={item.id} className="truncate" title={item.text}>
                {item.text}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {shown.length ? (
        <ol
          className="space-y-1 border-t border-border pt-3 text-xs"
          aria-label={translate('research.notebook.loop.steps', 'Loop steps')}
        >
          {shown.map((entry) => (
            <li
              key={entry.id}
              className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3"
            >
              <span
                className={cn(
                  'flex items-center gap-2 text-muted-foreground',
                  entry.kind === 'decision' && 'text-foreground'
                )}
              >
                {entry.kind === 'checkpoint' ? (
                  <span aria-hidden className="size-1.5 rounded-full bg-status-warning" />
                ) : null}
                {loopEntryLabel(entry.kind)}
              </span>
              <span className="truncate" title={entry.text}>
                {entry.text}
              </span>
              <time className="text-muted-foreground" dateTime={entry.at}>
                {researchRelativeTime(entry.at)}
              </time>
            </li>
          ))}
        </ol>
      ) : null}
      {timeline.length > COLLAPSED_ENTRIES ? (
        <Button size="xs" variant="ghost" onClick={() => setExpanded((value) => !value)}>
          {expanded
            ? translate('research.notebook.loop.showFewer', 'Show fewer')
            : translate('research.notebook.loop.showAll', 'Show all {{total}}', {
                total: timeline.length
              })}
        </Button>
      ) : null}
    </section>
  )
}
