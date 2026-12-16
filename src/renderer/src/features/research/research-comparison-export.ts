// The compare table as text a person can paste into a paper, a spreadsheet or a chat: Markdown
// (values at the precision the table shows) and CSV (every value in full, for a spreadsheet).
import { translate } from '@/i18n/i18n'
import type { ComparedRun } from './research-context-packet'
import { changedConfigKeys } from './research-config-comparison'
import {
  comparedMetricGroups,
  comparisonRows,
  type ComparisonRow,
  type ComparisonSummaryMode
} from './research-comparison-rows'
import { formatDeltaInColumn, formatMetricInColumn } from './research-metric-column-format'
import { metricGroupLabel } from './research-metric-label'

export type ComparisonExportInput = {
  entries: readonly ComparedRun[]
  baselineId: string | null
  summaryMode: ComparisonSummaryMode
}

/** A spreadsheet runs a cell that starts with one of these as a formula; a leading ' stops that. */
const FORMULA_START = /^[=+\-@\t\r]/

/** One CSV field (RFC 4180); a text cell cannot start a formula. Numbers pass `isNumber`. */
export function csvField(value: string, isNumber = false): string {
  const safe = !isNumber && FORMULA_START.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

function csvLine(fields: readonly string[]): string {
  return fields.join(',')
}

function baselineValue(row: ComparisonRow, baselineId: string | null): number | null {
  return row.cells.find((cell) => cell.run.id === baselineId)?.value ?? null
}

/** Whether a value's change against the baseline is worth showing: the runs measured alike. */
function showsDelta(row: ComparisonRow, runId: string, baselineId: string | null): boolean {
  const baseline = baselineValue(row, baselineId)
  const cell = row.cells.find((entry) => entry.run.id === runId)
  return (
    baseline !== null &&
    cell?.value !== null &&
    cell?.value !== undefined &&
    runId !== baselineId &&
    row.condition.condition !== 'different'
  )
}

function configRows(entries: readonly ComparedRun[]): { key: string; values: string[] }[] {
  return changedConfigKeys(entries.map((entry) => entry.config)).map((key) => ({
    key,
    values: entries.map((entry) => entry.config?.[key] ?? '')
  }))
}

/**
 * The table as CSV: `metric,summary,unit`, then each Run's value in full precision, then each
 * non-baseline Run's difference from the baseline. Settings that differ follow as `config.<key>`.
 */
export function comparisonCsv({ entries, baselineId, summaryMode }: ComparisonExportInput): string {
  const rows = comparisonRows(entries, comparedMetricGroups(entries), summaryMode)
  const hasBaseline = entries.some(({ run }) => run.id === baselineId)
  const deltaRuns = hasBaseline ? entries.filter(({ run }) => run.id !== baselineId) : []
  const lines = [
    csvLine([
      'metric',
      'summary',
      'unit',
      ...entries.map(({ run }) => csvField(run.name)),
      ...deltaRuns.map(({ run }) => csvField(`${run.name} - baseline`))
    ])
  ]
  for (const row of rows) {
    const unit = row.cells.find((cell) => cell.unit)?.unit ?? ''
    lines.push(
      csvLine([
        csvField(metricGroupLabel(row.group)),
        summaryMode,
        csvField(unit),
        ...row.cells.map((cell) => (cell.value === null ? '' : csvField(String(cell.value), true))),
        ...deltaRuns.map(({ run }) => {
          const cell = row.cells.find((entry) => entry.run.id === run.id)
          const base = baselineValue(row, baselineId)
          return showsDelta(row, run.id, baselineId) && cell?.value != null && base !== null
            ? csvField(String(Number((cell.value - base).toPrecision(12))), true)
            : ''
        })
      ])
    )
  }
  for (const setting of configRows(entries)) {
    lines.push(
      csvLine([
        csvField(`config.${setting.key}`),
        '',
        '',
        ...setting.values.map((value) => csvField(value)),
        ...deltaRuns.map(() => '')
      ])
    )
  }
  return `${lines.join('\r\n')}\r\n`
}

/** A Markdown table cell: pipes and line breaks cannot end the cell early. */
function markdownCell(text: string): string {
  return text.replaceAll('|', '\\|').replace(/\r?\n/g, ' ')
}

/**
 * The table as GitHub-flavored Markdown, as shown: values at the row's precision with their unit
 * and, beside a non-baseline Run, the difference from the baseline. Settings that differ follow
 * in a second table.
 */
export function comparisonMarkdown({
  entries,
  baselineId,
  summaryMode
}: ComparisonExportInput): string {
  const rows = comparisonRows(entries, comparedMetricGroups(entries), summaryMode)
  const heading =
    summaryMode === 'last'
      ? translate('research.comparison.table.metricLast', 'Metric · last observed')
      : translate('research.comparison.table.metricBest', 'Metric · best observed')
  const head = [
    heading,
    ...entries.map(({ run }) =>
      run.id === baselineId
        ? `${run.name} (${translate('research.comparison.table.baseline', 'baseline')})`
        : run.name
    )
  ]
  const lines = [
    `| ${head.map(markdownCell).join(' | ')} |`,
    `| ${head.map((_, index) => (index === 0 ? '---' : '---:')).join(' | ')} |`
  ]
  for (const row of rows) {
    const cells = row.cells.map((cell) => {
      if (cell.value === null) {
        return '—'
      }
      const value = `${formatMetricInColumn(cell.value, row.decimals)}${cell.unit ? ` ${cell.unit}` : ''}`
      const base = baselineValue(row, baselineId)
      return showsDelta(row, cell.run.id, baselineId) && base !== null
        ? `${value} (${formatDeltaInColumn(cell.value - base, row.decimals)})`
        : value
    })
    lines.push(`| ${[metricGroupLabel(row.group), ...cells].map(markdownCell).join(' | ')} |`)
  }
  const settings = configRows(entries)
  if (settings.length) {
    const settingHead = [
      translate('research.experimentWorkspace.compare.setting', 'Setting'),
      ...entries.map(({ run }) => run.name)
    ]
    lines.push(
      '',
      `| ${settingHead.map(markdownCell).join(' | ')} |`,
      `| ${settingHead.map(() => '---').join(' | ')} |`
    )
    for (const setting of settings) {
      lines.push(
        `| ${[`\`${setting.key}\``, ...setting.values.map((value) => value || '—')]
          .map(markdownCell)
          .join(' | ')} |`
      )
    }
  }
  return `${lines.join('\n')}\n`
}
