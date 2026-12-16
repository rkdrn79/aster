import { translate } from '@/i18n/i18n'
import type { ResearchHostOutage } from './use-research-host-outage'

/**
 * What a Run's reads say when something is off. A server that is out of reach is one quiet line;
 * any other failure is the red error, with the last good read still on screen below it.
 */
export function ResearchRunReadNotice({
  outage,
  error,
  manifestError,
  anyFileError,
  hasObservation
}: {
  outage: ResearchHostOutage | null
  error: string | null
  manifestError: string | null
  /** The log or the config could not be read. */
  anyFileError: boolean
  hasObservation: boolean
}): React.JSX.Element | null {
  if (outage) {
    return error || manifestError || anyFileError ? (
      <p role="status" className="text-sm text-muted-foreground">
        {outage.kind === 'offline'
          ? translate(
              'research.runs.serverNotConnected',
              'Server not connected. Showing what was last recorded.'
            )
          : translate('research.runs.serverReconnecting', 'Reconnecting to {{server}}…', {
              server: outage.label
            })}
      </p>
    ) : null
  }
  return (
    <>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {hasObservation
            ? translate(
                'research.runs.refreshFailedShowingLast',
                "Couldn't refresh; showing the last read. {{error}}",
                { error }
              )
            : error}
        </p>
      ) : null}
      {manifestError ? (
        <p role="alert" className="text-xs text-destructive">
          {translate('research.runs.manifestUnavailable', 'run.json unavailable: {{error}}', {
            error: manifestError
          })}
        </p>
      ) : null}
    </>
  )
}
