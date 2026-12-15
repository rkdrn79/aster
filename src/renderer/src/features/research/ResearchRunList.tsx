import { useCallback, useMemo, useState } from 'react'
import { Eye, SlidersHorizontal } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { formatUiRelativeTimeFromDate } from '@/i18n/relative-time-format'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import { useResearchRecords } from './research-records-store'
import {
  attachedFileNote,
  RunInspector,
  type ResearchMetricSourceHealth
} from './ResearchRunInspector'
import { selectResearchRun } from '../../../../shared/research/research-selection'
import {
  effectiveRunStatusFacts,
  withRecordedHost,
  type ResearchRunStatusFacts
} from './research-run-status-label'
import { useResearchRunHosts } from './research-run-hosts'
import { ResearchRunHostNote } from './ResearchRunHostBadge'
import { researchRunAttempts } from '../../../../shared/research/research-run-attempts'
import { ResearchRunStatusLine } from './ResearchRunStatusLine'
import { catalogRunReference } from './use-research-harness-experiment'
import { researchWatchText } from './research-watch-condition-text'
import type { ResearchFinding } from '../../../../shared/research/research-quality-findings'
import { ResearchRunFindingBadge } from './ResearchRunFindingBadge'
import type { ResearchRunSummary } from '../../../../shared/research/research-run-summary'
import { sortResearchRuns, type ResearchRunSort } from './research-run-list-sort'
import {
  RUN_STATUS_FILTERS,
  sortLabel,
  sortWord,
  sourceSummary,
  statusFilterLabel
} from './research-run-list-text'

const NO_NOTES: ResearchRunSummary['notes'] = []
const RUN_SORTS: readonly ResearchRunSort[] = ['newest', 'name', 'status', 'metric']

function runSortOf(value: string): ResearchRunSort {
  return RUN_SORTS.find((sort) => sort === value) ?? 'newest'
}

export type ResearchRunComparison = {
  /** This Experiment's checked Runs. */
  checkedIds: string[]
  /** The brief's baseline, compared always, so its box stays checked. */
  lockedId: string | null
  /** No room for another Run. */
  full: boolean
  onToggle: (id: string) => void
}

/** The Runs tab: a filterable Run list and the selected Run's inspector. */
export function ResearchRunList({
  runs,
  selectedRunId,
  comparison,
  markAttached,
  onDetach,
  liveStatuses,
  watches,
  findingsByRun,
  summaries,
  compareAction
}: {
  runs: ResearchRunRecord[]
  selectedRunId: string | null
  comparison: ResearchRunComparison
  /** Marks Runs outside the research/ catalog, in Experiments that have one. */
  markAttached: boolean
  onDetach: (id: string) => void
  /** run.json status by `<experiment>/<run>`, for Runs in the project's research/ catalog. */
  liveStatuses: ReadonlyMap<string, ResearchRunStatusFacts>
  /** Active watch conditions by `<experiment>/<run>`. */
  watches: ReadonlyMap<string, string[]>
  /** Open quality findings by `<experiment>/<run>`. */
  findingsByRun: ReadonlyMap<string, ResearchFinding[]>
  /** summary.json by `<experiment>/<run>`, for the agents' notes on the selected Run. */
  summaries: ReadonlyMap<string, ResearchRunSummary | null>
  /** Compare the checked Runs; sits at the end of the search row instead of a row of its own. */
  compareAction?: React.ReactNode
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sort, setSort] = useState<ResearchRunSort>('newest')
  const [sourceHealth, setSourceHealth] = useState<Record<string, ResearchMetricSourceHealth>>({})
  const onSourceHealthChange = useCallback((id: string, health: ResearchMetricSourceHealth) => {
    setSourceHealth((current) => ({ ...current, [id]: health }))
  }, [])
  const selected = runs.find((run) => run.id === selectedRunId)
  const liveOf = (run: ResearchRunRecord): ResearchRunStatusFacts | null => {
    const reference = catalogRunReference(run)
    return reference ? (liveStatuses.get(reference) ?? null) : null
  }
  const watchOf = (run: ResearchRunRecord): string | null => {
    const reference = catalogRunReference(run)
    const conditions = reference ? watches.get(reference) : undefined
    return conditions?.length ? researchWatchText(conditions) : null
  }
  const findingsOf = (run: ResearchRunRecord): ResearchFinding[] => {
    const reference = catalogRunReference(run)
    return reference ? (findingsByRun.get(reference) ?? []) : []
  }
  const hostOf = useResearchRunHosts(runs)
  const attempts = useMemo(() => researchRunAttempts(runs), [runs])
  const statusOf = (run: ResearchRunRecord): ResearchRunStatusFacts =>
    withRecordedHost(effectiveRunStatusFacts(run, liveOf(run)), hostOf(run)?.recordedOn)
  const primaryOf = (run: ResearchRunRecord): ResearchRunSummary['primary'] =>
    summaries.get(catalogRunReference(run) ?? '')?.primary ?? null
  const hasPrimary = runs.some((run) => primaryOf(run)?.last)
  const search = query.trim().toLowerCase()
  const filtered = statusFilter !== 'all' || sort !== 'newest'
  const attachedLabel = translate('research.runs.attachedFile', 'attached file')
  const filterTitle = translate('research.runs.filter', 'Filter and sort Runs')
  const filterLabel = [
    statusFilter !== 'all' ? statusFilterLabel(statusFilter) : null,
    sort !== 'newest'
      ? translate('research.runs.sortedBy', 'sorted by {{order}}', {
          order: sortWord(sort)
        })
      : null
  ]
    .filter(Boolean)
    .join(' · ')
  const matchingRuns = sortResearchRuns(
    runs.filter(
      (run) =>
        (statusFilter === 'all' || statusOf(run).state === statusFilter) &&
        (run.name.toLowerCase().includes(search) || run.sourcePath.toLowerCase().includes(search))
    ),
    sort,
    { statusOf, primaryOf }
  )
  return (
    // Why a container query: list and inspector sit side by side when this view has the room (it
    // can be one narrow column of the panel dock), whatever the window is.
    <div className="@container min-w-0">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 @2xl:grid-cols-[minmax(220px,300px)_minmax(0,1fr)]">
        {/* Why sticky: the inspector is long; the list stays in reach while it scrolls. */}
        <div className="scrollbar-sleek min-w-0 space-y-2 @2xl:sticky @2xl:top-0 @2xl:max-h-[calc(100vh-9rem)] @2xl:self-start @2xl:overflow-y-auto @2xl:pr-1">
          {/* Why one row: status and order live in a popover so the Runs start right below. */}
          <div className="flex items-center gap-1.5">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={translate('research.runs.search', 'Search runs')}
              aria-label={translate('research.runs.searchLabel', 'Find a Run or source')}
              className="h-8 min-w-24 flex-1"
            />
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  size="icon-sm"
                  variant={filtered ? 'secondary' : 'ghost'}
                  aria-label={filtered ? `${filterTitle} (${filterLabel})` : filterTitle}
                  title={filtered ? `${filterTitle} · ${filterLabel}` : filterTitle}
                  className="relative shrink-0"
                >
                  <SlidersHorizontal aria-hidden className="size-4" />
                  {filtered ? (
                    <span
                      aria-hidden
                      className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-foreground"
                    />
                  ) : null}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-60">
                <div className="space-y-3">
                  <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                    {translate('research.runs.filterStatus', 'Status')}
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger
                        aria-label={translate(
                          'research.runs.filterByStatus',
                          'Filter Runs by recorded status'
                        )}
                        size="sm"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RUN_STATUS_FILTERS.map((value) => (
                          <SelectItem key={value} value={value}>
                            {statusFilterLabel(value)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                    {translate('research.runs.filterOrder', 'Order')}
                    <Select value={sort} onValueChange={(value) => setSort(runSortOf(value))}>
                      <SelectTrigger
                        aria-label={translate('research.runs.sortLabel', 'Sort Runs')}
                        size="sm"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RUN_SORTS.filter((value) => value !== 'metric' || hasPrimary).map(
                          (value) => (
                            <SelectItem key={value} value={value}>
                              {sortLabel(value)}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                  </label>
                </div>
              </PopoverContent>
            </Popover>
            {compareAction}
          </div>
          {matchingRuns.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">
              {translate('research.runs.noMatch', 'No runs match')}
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {matchingRuns.map((run) => {
              const status = statusOf(run)
              const summary = sourceSummary(sourceHealth[run.id], status.state !== 'unknown')
              const watched = watchOf(run)
              const locked = comparison.lockedId === run.id
              const checked = locked || comparison.checkedIds.includes(run.id)
              const attached = markAttached && !catalogRunReference(run)
              const started = status.startedAt ?? run.createdAt
              const attempt = attempts.get(run.id)
              return (
                <li key={run.id} className="flex items-start gap-2 px-1">
                  <Checkbox
                    aria-label={translate('research.runs.compareRun', 'Compare {{name}}', {
                      name: run.name
                    })}
                    title={
                      locked
                        ? translate('research.runs.baselineLocked', 'Baseline, always compared')
                        : undefined
                    }
                    className="mt-2"
                    checked={checked}
                    disabled={locked || (!checked && comparison.full)}
                    onCheckedChange={() => comparison.onToggle(run.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <Button
                      variant={selected?.id === run.id ? 'secondary' : 'ghost'}
                      size="sm"
                      className="w-full justify-start"
                      aria-current={selected?.id === run.id ? 'true' : undefined}
                      onClick={() =>
                        void useResearchRecords
                          .getState()
                          .update((current) => selectResearchRun(current, run.id))
                          .catch(() => undefined)
                      }
                    >
                      <span className="truncate">{run.name}</span>
                      {attempt ? (
                        <span
                          className="shrink-0 text-xs text-muted-foreground tabular-nums"
                          title={translate(
                            'research.runs.attempt',
                            'Attempt {{attempt}} of {{of}} with this name',
                            {
                              attempt: attempt.attempt,
                              of: attempt.of
                            }
                          )}
                        >
                          #{attempt.attempt}
                        </span>
                      ) : null}
                      {locked ? (
                        <Badge variant="outline">
                          {translate('research.runs.baseline', 'Baseline')}
                        </Badge>
                      ) : null}
                      <ResearchRunFindingBadge findings={findingsOf(run)} />
                      {watched ? (
                        <span
                          role="img"
                          aria-label={watched}
                          title={watched}
                          className="ml-auto inline-flex shrink-0 text-muted-foreground"
                        >
                          <Eye aria-hidden className="size-4" />
                        </span>
                      ) : null}
                    </Button>
                    {status.state !== 'unknown' ||
                    status.remote ||
                    status.stage ||
                    summary ||
                    attached ||
                    started ? (
                      <p className="mt-0.5 flex min-w-0 items-center gap-1 px-3 text-xs text-muted-foreground">
                        {status.state !== 'unknown' || status.remote || status.stage ? (
                          <ResearchRunStatusLine facts={status} />
                        ) : null}
                        {status.recordedOn && status.state !== 'running' ? (
                          <ResearchRunHostNote host={status.recordedOn} />
                        ) : null}
                        {[attached ? attachedLabel : null, summary]
                          .filter((part): part is string => Boolean(part))
                          .map((part, index) => (
                            <span
                              key={part}
                              className="truncate"
                              title={part === attachedLabel ? attachedFileNote() : undefined}
                            >
                              {status.state !== 'unknown' || status.remote || index > 0 ? '· ' : ''}
                              {part}
                            </span>
                          ))}
                        {started ? (
                          <time
                            dateTime={started}
                            title={translate('research.runs.started', 'Started {{time}}', {
                              time: new Date(started).toLocaleString(getIntlLocale())
                            })}
                            className="ml-auto shrink-0 pl-1 tabular-nums"
                          >
                            {formatUiRelativeTimeFromDate(started)}
                          </time>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
        {selected ? (
          <div className="min-w-0 space-y-3">
            {matchingRuns.every((run) => run.id !== selected.id) ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <span>
                  {translate('research.runs.hiddenByFilter', '{{name}} is hidden by the filter.', {
                    name: selected.name
                  })}
                </span>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    setQuery('')
                    setStatusFilter('all')
                  }}
                >
                  {translate('research.runs.clearFilters', 'Clear filters')}
                </Button>
              </div>
            ) : null}
            <RunInspector
              key={selected.id}
              run={selected}
              live={liveOf(selected)}
              hostFacts={hostOf(selected)}
              watched={watchOf(selected)}
              findings={findingsOf(selected)}
              notes={summaries.get(catalogRunReference(selected) ?? '')?.notes ?? NO_NOTES}
              attachedFile={!catalogRunReference(selected)}
              onDetach={onDetach}
              onSourceHealthChange={onSourceHealthChange}
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {translate('research.runs.select', 'Select a run')}
          </p>
        )}
      </div>
    </div>
  )
}
