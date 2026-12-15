import { translate } from '@/i18n/i18n'
import type { RunObservation } from './research-source-reader'

/** The Run's last value and point count per metric, or a note when it has no numeric metrics. */
export function ResearchRunMetricTable({
  observation,
  showSplit
}: {
  observation: RunObservation
  showSplit: boolean
}): React.JSX.Element {
  return (
    <>
      {observation.metrics.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="pb-2">{translate('research.runs.metric', 'Metric')}</th>
                {showSplit ? (
                  <th className="pb-2">{translate('research.runs.split', 'Split')}</th>
                ) : null}
                <th className="pb-2">{translate('research.runs.lastValue', 'Last value')}</th>
                <th className="pb-2">{translate('research.runs.points', 'Points')}</th>
              </tr>
            </thead>
            <tbody>
              {[
                ...new Set(observation.events.map((event) => `${event.metric}\u0000${event.split}`))
              ].map((key) => {
                const [metric, split] = key.split('\u0000')
                const values = observation.events.filter(
                  (event) => event.metric === metric && event.split === split
                )
                const last = values.at(-1)
                return (
                  <tr key={key} className="border-t border-border">
                    <td className="py-2 font-mono">{metric}</td>
                    {showSplit ? <td>{split}</td> : null}
                    <td className="font-mono tabular-nums">{last?.value ?? '—'}</td>
                    <td className="tabular-nums">{values.length}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {translate('research.runs.noMetrics', 'No numeric metrics found')}
        </p>
      )}
    </>
  )
}
