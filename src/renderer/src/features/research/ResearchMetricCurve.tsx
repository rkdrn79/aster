import { useMemo, useRef, useState } from 'react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { MetricEvent } from './research-source-reader'
import { chartSegments, emaSmooth, lastEventAtRepeatedX } from './research-metric-chart'
import { metricColumnDecimals } from './research-metric-column-format'
import { ResearchMetricChartPlot, SeriesSwatch, type PlotSeries } from './ResearchMetricChartPlot'
import { ChartExportButton, ChartExportContextMenu } from './ResearchChartExportMenu'
import { chartPng } from './research-chart-image'
import { safeDownloadName } from './research-save-to-computer'

type CurveSeries = { id: string; name: string; events: MetricEvent[] }

// One accent on the run that matters; the others are graphite steps told apart by their dash, like
// a printed figure. A sixth series folds into muted ink instead of cycling.
type SeriesStyle = { color: string; dash?: string }
const LEAD: SeriesStyle = { color: 'var(--chart-2)' }
const NEUTRAL: SeriesStyle[] = [
  { color: 'var(--chart-1)' },
  { color: 'var(--chart-1)', dash: '6 4' },
  { color: 'var(--muted-foreground)' },
  { color: 'var(--muted-foreground)', dash: '2 3' }
]
const FOLDED_COLOR = 'var(--muted-foreground)'
const SMOOTHING = { off: 0, low: 0.6, high: 0.9 } as const
type Smoothing = keyof typeof SMOOTHING

function isSmoothing(value: string): value is Smoothing {
  return value in SMOOTHING
}

/** Metric curves with axes, a crosshair readout, a legend, log scale and smoothing. */
export function ResearchMetricCurve({
  series,
  xLabel,
  valueLabel = translate('research.runInspector.curve.value', 'value'),
  leadId
}: {
  series: CurveSeries[]
  xLabel: string
  /** Names the y-axis for screen readers, e.g. `loss / train`. */
  valueLabel?: string
  /** The run drawn in the accent; the first series when unset. */
  leadId?: string
}): React.JSX.Element {
  const [logY, setLogY] = useState(false)
  const [smoothing, setSmoothing] = useState<Smoothing>('off')
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const plotRef = useRef<HTMLDivElement | null>(null)

  const prepared = useMemo(() => {
    const lead = series.some((entry) => entry.id === leadId) ? leadId : series[0]?.id
    let neutral = 0
    return series.map((entry) => {
      const isLead = entry.id === lead
      const style: SeriesStyle | undefined = isLead ? LEAD : NEUTRAL[neutral++]
      return {
        id: entry.id,
        name: entry.name,
        color: style?.color ?? FOLDED_COLOR,
        dash: style?.dash,
        lead: isLead,
        folded: !style,
        raw: chartSegments(entry.events).map(lastEventAtRepeatedX),
        eventCount: entry.events.length
      }
    })
  }, [series, leadId])
  const pointCount = prepared.reduce((total, entry) => total + entry.raw.flat().length, 0)
  const repeatedStepEvents =
    prepared.reduce((total, entry) => total + entry.eventCount, 0) - pointCount
  const allValues = prepared.flatMap((entry) => entry.raw.flat().map((point) => point.value))
  const canLog = allValues.length > 0 && allValues.every((value) => value > 0)
  const visible: PlotSeries[] = prepared
    .filter((entry) => !hidden.has(entry.id) && entry.raw.length)
    .map((entry) => ({
      ...entry,
      smoothed:
        smoothing === 'off'
          ? null
          : entry.raw.map((segment) => emaSmooth(segment, SMOOTHING[smoothing]))
    }))

  const exportSource = {
    png: async () => {
      const plot = plotRef.current?.querySelector<SVGSVGElement>('svg[role="img"]')
      if (!plot) {
        throw new Error(translate('research.chart.notShown', 'The chart is not on screen.'))
      }
      return chartPng(plot, {
        title: `${valueLabel} · ${xLabel}`,
        legend: visible.map((entry) => ({ name: entry.name, color: entry.color, dash: entry.dash }))
      })
    },
    fileName: `${safeDownloadName(
      series.length === 1 ? `${series[0]?.name ?? 'run'}-${valueLabel}` : `compare-${valueLabel}`,
      'chart'
    )}.png`
  }

  if (!pointCount) {
    return (
      <p className="text-sm text-muted-foreground">
        {translate('research.runInspector.curve.noPoints', 'No points for this metric')}
      </p>
    )
  }

  function toggle(id: string): void {
    setHidden((current) => {
      const next = new Set(current)
      if (!next.delete(id)) {
        next.add(id)
      }
      return next
    })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <label
          className={cn('flex items-center gap-2', !canLog && 'opacity-50')}
          title={
            canLog
              ? undefined
              : translate(
                  'research.runInspector.curve.logScaleNeedsPositive',
                  'Log scale needs every value above zero'
                )
          }
        >
          <Switch
            checked={logY && canLog}
            disabled={!canLog}
            onCheckedChange={setLogY}
            aria-label={translate('research.runInspector.curve.logScale', 'Log scale')}
          />
          {translate('research.runInspector.curve.logScale', 'Log scale')}
        </label>
        <div className="flex items-center gap-2">
          <span id="metric-curve-smoothing">
            {translate('research.runInspector.curve.smoothing', 'Smoothing')}
          </span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="xs"
            value={smoothing}
            onValueChange={(value) => isSmoothing(value) && setSmoothing(value)}
            aria-labelledby="metric-curve-smoothing"
          >
            <ToggleGroupItem value="off">
              {translate('research.runInspector.curve.smoothingOff', 'Off')}
            </ToggleGroupItem>
            <ToggleGroupItem value="low" title="EMA 0.6">
              {translate('research.runInspector.curve.smoothingLow', 'Low')}
            </ToggleGroupItem>
            <ToggleGroupItem value="high" title="EMA 0.9">
              {translate('research.runInspector.curve.smoothingHigh', 'High')}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        {visible.length ? <ChartExportButton source={exportSource} /> : null}
      </div>
      {visible.length ? (
        <ChartExportContextMenu source={exportSource}>
          <div ref={plotRef}>
            <ResearchMetricChartPlot
              series={visible}
              xLabel={xLabel}
              valueLabel={valueLabel}
              logY={logY && canLog}
              decimals={metricColumnDecimals(allValues)}
            />
          </div>
        </ChartExportContextMenu>
      ) : (
        <p className="rounded-lg bg-muted/60 p-6 text-center text-xs text-muted-foreground dark:bg-muted/45">
          {translate(
            'research.runInspector.curve.allHidden',
            'Every run is hidden; pick one in the legend'
          )}
        </p>
      )}
      {prepared.length > 1 ? (
        <ul
          aria-label={translate('research.runInspector.curve.legend', 'Legend')}
          className="flex flex-wrap gap-x-3 gap-y-1 text-xs"
        >
          {prepared.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                aria-pressed={!hidden.has(entry.id)}
                onClick={() => toggle(entry.id)}
                title={
                  hidden.has(entry.id)
                    ? translate('research.runInspector.curve.showSeries', 'Show on the chart')
                    : translate('research.runInspector.curve.hideSeries', 'Hide from the chart')
                }
                className={cn(
                  'flex items-center gap-2 rounded-md px-2 py-0.5 transition-colors duration-(--duration-fast) hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  hidden.has(entry.id) && 'text-muted-foreground line-through'
                )}
              >
                <SeriesSwatch color={entry.color} dash={entry.dash} />
                {entry.name}
                {entry.folded ? (
                  <span className="text-muted-foreground">
                    {translate('research.runInspector.curve.other', '(other)')}
                  </span>
                ) : null}
                {!entry.raw.length ? (
                  <span className="text-muted-foreground">
                    · {translate('research.runInspector.curve.seriesNoPoints', 'no points')}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {pointCount === 1 ? (
        <p className="text-2xs text-muted-foreground">
          {translate(
            'research.runInspector.curve.onePoint',
            'One point so far; the curve fills in as the run logs more'
          )}
        </p>
      ) : null}
      {pointCount > 1000 ? (
        <p className="text-2xs text-muted-foreground">
          {translate(
            'research.runInspector.curve.downsampled',
            'Display downsampled; table summaries use every parsed value'
          )}
        </p>
      ) : null}
      {repeatedStepEvents > 0 ? (
        <p className="text-2xs text-muted-foreground">
          {translate(
            'research.runInspector.curve.repeatedX',
            'Repeated x-axis values show the last recorded value within each segment; source events are unchanged.'
          )}
        </p>
      ) : null}
    </div>
  )
}
