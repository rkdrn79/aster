import { compareRecordedConditions } from '../../../../shared/research/research-run-manifest'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import type { ComparedRun } from './research-context-packet'
import { observedMetricValue } from './research-metric-summary'
import { comparabilityNote } from './research-comparability-note'
import { metricColumnDecimals } from './research-metric-column-format'

export type ComparisonSummaryMode = 'last' | 'best'

export type ComparisonCell = {
  run: ResearchRunRecord
  unit: string | null | undefined
  /** The best value was asked for, but the metric records no better direction. */
  bestUnknown: boolean
  value: number | null
}

export type ComparisonRow = {
  /** `metric\u0000split`. */
  group: string
  condition: ReturnType<typeof compareRecordedConditions>
  cells: ComparisonCell[]
  note: string | null
  /** One precision per row, so 27.09 and 27.4922 never sit side by side. */
  decimals: number
}

/** Every metric (with its split) any compared Run logged, in first-seen order. */
export function comparedMetricGroups(entries: readonly ComparedRun[]): string[] {
  return [
    ...new Set(
      entries.flatMap(
        (entry) =>
          entry.observation?.events.map((event) => `${event.metric}\u0000${event.split}`) ?? []
      )
    )
  ]
}

/** The table the person sees: one row per metric, one value per compared Run. */
export function comparisonRows(
  entries: readonly ComparedRun[],
  metricNames: readonly string[],
  summaryMode: ComparisonSummaryMode
): ComparisonRow[] {
  return metricNames.map((group) => {
    const [metric, split] = group.split('\u0000')
    const relevant = entries.filter(({ observation }) =>
      observation?.events.some((event) => event.metric === metric && event.split === split)
    )
    const condition = compareRecordedConditions(
      relevant.map(({ manifest }) => manifest),
      metric
    )
    const cells = entries.map(({ run, observation, manifest }): ComparisonCell => {
      const values =
        observation?.events.filter((event) => event.metric === metric && event.split === split) ??
        []
      const definition = manifest?.metrics?.definitions?.[metric]
      return {
        run,
        unit: definition?.unit,
        bestUnknown: values.length > 0 && summaryMode === 'best' && !definition?.direction,
        value: observedMetricValue(values, summaryMode, definition?.direction)
      }
    })
    return {
      group,
      condition,
      cells,
      note: comparabilityNote(condition, relevant.length < entries.length, {
        omitUnrecorded: true
      }),
      decimals: metricColumnDecimals(cells.flatMap((cell) => cell.value ?? []))
    }
  })
}
