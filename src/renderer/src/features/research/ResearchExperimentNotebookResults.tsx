import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import { readResearchTextFile } from './research-file-reader'
import {
  configSeedKey,
  notebookResultRows,
  runSummaryOf
} from './research-experiment-notebook-results'
import type { ExperimentWorkspace } from './research-experiment-workspace-state'
import {
  summaryMetricLabel,
  type SummaryValueMode
} from './research-experiment-workspace-summary-format'
import {
  formatDeltaInColumn,
  formatMetricInColumn,
  formatSpreadInColumn
} from './research-metric-column-format'
import { NotebookSection } from './ResearchExperimentNotebookLayout'
import { ResearchRunStatusLine } from './ResearchRunStatusLine'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { ResearchRunContextMenu } from './research-run-actions'

const SHOWN = 8
const NO_KEYS = new Map<string, string | null>()

/**
 * Each Run's config.json identity apart from the seed, so seeds share a Results row. Read once per
 * set of Runs; a Run without a readable config stays on its own row.
 */
function useConfigSeedKeys(runs: readonly ResearchRunRecord[]): ReadonlyMap<string, string | null> {
  const key = runs.map((run) => `${run.id}:${run.configPath ?? ''}`).join(',')
  const [loaded, setLoaded] = useState<{ key: string; keys: Map<string, string | null> } | null>(
    null
  )
  useEffect(() => {
    let active = true
    const withConfig = runs.filter((run) => run.configPath)
    void Promise.all(
      withConfig.map(async (run): Promise<[string, string | null]> => {
        const content = await readResearchTextFile(run, run.configPath ?? '').catch(() => null)
        return [run.id, content === null ? null : configSeedKey(content)]
      })
    ).then((entries) => {
      if (active) {
        setLoaded({ key, keys: new Map(entries) })
      }
    })
    return () => {
      active = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the Run list is rebuilt on every store write; only its IDs and config paths decide a reread.
  }, [key])
  return loaded?.key === key ? loaded.keys : NO_KEYS
}

/** Each Run, or each config over its seeds, against the baseline on the primary metric. */
export function ResearchExperimentNotebookResults({
  workspace
}: {
  workspace: ExperimentWorkspace
}): React.JSX.Element | null {
  const [mode, setMode] = useState<SummaryValueMode>('last')
  const { runs, statusOf, baseline, summaries } = workspace
  const configKeys = useConfigSeedKeys(runs)
  const summaryOf = useMemo(() => runSummaryOf(summaries.byRun), [summaries.byRun])
  const baselineRunId = baseline?.run?.id ?? null
  const baselineReference = baseline?.reference ?? null
  const table = useMemo(
    () =>
      notebookResultRows({
        runs,
        statusOf,
        summaryOf,
        configKeyOf: (run) => configKeys.get(run.id) ?? null,
        baselineRunId,
        baselineReference,
        mode
      }),
    [runs, statusOf, summaryOf, configKeys, baselineRunId, baselineReference, mode]
  )
  if (!workspace.experiment) {
    return null
  }
  const metric = summaryMetricLabel(runs.map(summaryOf))
  const showDelta = Boolean(metric && baselineReference)
  const baselineName = baseline?.run?.name ?? baseline?.reference
  const rows = table.rows.slice(0, SHOWN)
  const decimals = workspace.metricDecimals
  return (
    <NotebookSection
      label={translate('research.notebook.results.label', 'Results')}
      action={
        metric ? (
          <ToggleGroup
            type="single"
            variant="outline"
            size="xs"
            value={mode}
            onValueChange={(value) => value && setMode(value === 'best' ? 'best' : 'last')}
            aria-label={translate('research.notebook.results.metricValue', 'Primary metric value')}
          >
            <ToggleGroupItem value="last">
              {translate('research.notebook.results.last', 'Last')}
            </ToggleGroupItem>
            <ToggleGroupItem value="best">
              {translate('research.notebook.results.best', 'Best')}
            </ToggleGroupItem>
          </ToggleGroup>
        ) : null
      }
    >
      {runs.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-3 font-normal">
                  {translate('research.notebook.results.run', 'Run')}
                </th>
                <th className="py-2 pr-3 font-normal">
                  {translate('research.notebook.results.state', 'State')}
                </th>
                {metric ? (
                  <th
                    className="py-2 pr-3 text-right font-normal"
                    title={
                      metric.direction === 'maximize'
                        ? translate('research.notebook.results.higherIsBetter', 'Higher is better')
                        : translate('research.notebook.results.lowerIsBetter', 'Lower is better')
                    }
                  >
                    {metric.label} {metric.direction === 'maximize' ? '↑' : '↓'}
                  </th>
                ) : null}
                {showDelta ? (
                  <th className="py-2 pr-3 text-right font-normal">
                    {translate('research.notebook.results.versus', 'vs {{name}}', {
                      name: baselineName ?? ''
                    })}
                  </th>
                ) : null}
                {table.grouped ? (
                  <th className="py-2 text-right font-normal">
                    {translate('research.notebook.results.seeds', 'Seeds')}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <ResearchRunContextMenu
                  key={row.key}
                  run={row.lead}
                  lead={
                    <ContextMenuItem onSelect={() => workspace.openRun(row.lead.id)}>
                      {translate('research.runActions.open', 'Open Run')}
                    </ContextMenuItem>
                  }
                >
                  <tr
                    className="cursor-pointer border-b border-border hover:bg-accent"
                    onClick={() => workspace.openRun(row.lead.id)}
                  >
                    <td className="max-w-64 py-2 pr-3">
                      <button
                        type="button"
                        title={row.name}
                        className="max-w-full truncate rounded-sm text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={(event) => {
                          event.stopPropagation()
                          workspace.openRun(row.lead.id)
                        }}
                      >
                        {row.name}
                      </button>
                    </td>
                    <td className="py-2 pr-3 text-xs text-muted-foreground">
                      <ResearchRunStatusLine facts={statusOf(row.lead)} />
                    </td>
                    {metric ? (
                      <td
                        className="py-2 pr-3 text-right font-mono tabular-nums"
                        title={
                          row.step !== null
                            ? translate('research.notebook.results.step', 'step {{step}}', {
                                step: row.step
                              })
                            : undefined
                        }
                      >
                        {row.value === null ? (
                          '—'
                        ) : (
                          // The signature: a figure traced to its Run (surfaces.css → traced-number).
                          <span className="traced-number">
                            {formatMetricInColumn(row.value, decimals)}
                          </span>
                        )}
                        {row.spread !== null ? (
                          <span className="text-muted-foreground">
                            {' '}
                            {formatSpreadInColumn(row.spread, decimals)}
                          </span>
                        ) : null}
                      </td>
                    ) : null}
                    {showDelta ? (
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-muted-foreground">
                        {row.isBaseline
                          ? translate('research.notebook.results.baseline', 'baseline')
                          : row.delta === null
                            ? '—'
                            : formatDeltaInColumn(row.delta, decimals)}
                      </td>
                    ) : null}
                    {table.grouped ? (
                      <td className="py-2 text-right tabular-nums text-muted-foreground">
                        {row.seeds}
                      </td>
                    ) : null}
                  </tr>
                </ResearchRunContextMenu>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted-foreground">
            {workspace.scope
              ? translate(
                  'research.notebook.results.emptyScoped',
                  'No Runs yet. They appear here when an agent launches them with run exec.'
                )
              : translate('research.notebook.results.empty', 'No Runs yet.')}
          </p>
          <Button size="xs" variant="ghost" onClick={workspace.openAttach}>
            {translate('research.notebook.results.attachRun', 'Attach run')}
          </Button>
        </div>
      )}
      {runs.length > rows.length ? (
        <Button size="xs" variant="ghost" onClick={() => workspace.setPage('runs')}>
          {translate('research.notebook.results.allRuns', 'All {{total}} Runs', {
            total: runs.length
          })}
        </Button>
      ) : null}
    </NotebookSection>
  )
}
