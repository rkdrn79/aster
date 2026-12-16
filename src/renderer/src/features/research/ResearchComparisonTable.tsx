import { translate } from '@/i18n/i18n'
import type { ComparedRun } from './research-context-packet'
import { unrecordedConditionsNote } from './research-comparability-note'
import { comparisonRows, type ComparisonSummaryMode } from './research-comparison-rows'
import { metricGroupLabel } from './research-metric-label'
import { formatDeltaInColumn, formatMetricInColumn } from './research-metric-column-format'

export function ResearchComparisonTable({
  entries,
  metricNames,
  baselineId,
  summaryMode
}: {
  entries: ComparedRun[]
  metricNames: string[]
  baselineId: string | null
  summaryMode: ComparisonSummaryMode
}): React.JSX.Element {
  const rows = comparisonRows(entries, metricNames, summaryMode)
  const tableNote = unrecordedConditionsNote(rows.map((row) => row.condition))
  const hasBaseline = entries.some(({ run }) => run.id === baselineId)

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl bg-card shadow-raised">
        <table className="w-full min-w-xl text-left text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-3">
                {summaryMode === 'last'
                  ? translate('research.comparison.table.metricLast', 'Metric · last observed')
                  : translate('research.comparison.table.metricBest', 'Metric · best observed')}
              </th>
              {entries.map(({ run }) => (
                <th key={run.id} className="p-3" title={run.name}>
                  {run.name}
                  {run.id === baselineId ? (
                    ` · ${translate('research.comparison.table.baseline', 'baseline')}`
                  ) : hasBaseline ? (
                    <span className="block text-2xs font-normal text-muted-foreground">
                      {translate('research.comparison.table.deltaHeading', 'value · Δ vs baseline')}
                    </span>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ group, condition, cells, note, decimals }) => {
              const baseline = cells.find((cell) => cell.run.id === baselineId)?.value ?? null
              return (
                <tr key={group} className="border-t border-border">
                  <th className="p-3 font-mono font-medium">
                    {metricGroupLabel(group)}
                    {note ? (
                      <span className="mt-1 block font-sans text-xs font-normal text-muted-foreground">
                        {note}
                      </span>
                    ) : null}
                  </th>
                  {cells.map(({ run, unit, value, bestUnknown }) => (
                    <td
                      key={run.id}
                      className="p-3 font-mono tabular-nums"
                      title={
                        bestUnknown
                          ? translate(
                              'research.comparison.table.directionNotRecorded',
                              'Better direction not recorded'
                            )
                          : undefined
                      }
                    >
                      {value === null ? '—' : formatMetricInColumn(value, decimals)}
                      {value !== null && unit ? ` ${unit}` : ''}
                      {value !== null &&
                      baseline !== null &&
                      run.id !== baselineId &&
                      condition.condition !== 'different' ? (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {formatDeltaInColumn(value - baseline, decimals)}
                        </span>
                      ) : null}
                    </td>
                  ))}
                </tr>
              )
            })}
            {entries.some(({ error, observation }) => error || observation?.errorRows) ? (
              <tr className="border-t border-border">
                <th className="p-3">
                  {translate('research.comparison.table.problems', 'Problems')}
                </th>
                {entries.map(({ run, error, observation }) => (
                  <td key={run.id} className="p-3 text-xs text-muted-foreground">
                    {error ??
                      (observation?.errorRows
                        ? translate(
                            'research.comparison.table.unreadableRows',
                            '{{count}} unreadable rows',
                            {
                              count: observation.errorRows,
                              defaultValue_one: '{{count}} unreadable row'
                            }
                          )
                        : null)}
                  </td>
                ))}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {tableNote ? <p className="text-xs text-muted-foreground">{tableNote}</p> : null}
    </div>
  )
}
