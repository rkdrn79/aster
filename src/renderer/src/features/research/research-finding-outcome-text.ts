import { translate } from '@/i18n/i18n'

const OUTCOME = /^(Cancelled|Failed|Exited with code (\d+))(?: after (.+))?$/u
const DURATION_SECONDS = /^(\d+) s$/u
const DURATION_MINUTES = /^(\d+) min$/u
const DURATION_HOURS = /^(\d+) h (\d+) min$/u

/** The harness writes `45 s`, `12 min` or `2 h 5 min`; any other text stays as written. */
export function localizedDuration(text: string): string {
  const seconds = DURATION_SECONDS.exec(text)
  if (seconds) {
    return translate('research.notebook.finding.duration.seconds', '{{n}} s', { n: seconds[1] })
  }
  const minutes = DURATION_MINUTES.exec(text)
  if (minutes) {
    return translate('research.notebook.finding.duration.minutes', '{{n}} min', { n: minutes[1] })
  }
  const hours = DURATION_HOURS.exec(text)
  return hours
    ? translate('research.notebook.finding.duration.hours', '{{h}} h {{m}} min', {
        h: hours[1],
        m: hours[2]
      })
    : text
}

/**
 * How a Run ended: `Cancelled after 47 min`, `Failed`, `Exited with code 1 after 47 min`. The
 * harness records it in English; any other wording stays as the record has it.
 */
export function localizedOutcome(text: string): string {
  const match = OUTCOME.exec(text)
  if (!match) {
    return text
  }
  const [, kind, code, took] = match
  const duration = took ? localizedDuration(took) : null
  if (kind === 'Cancelled') {
    return duration
      ? translate(
          'research.notebook.finding.outcome.cancelledAfter',
          'Cancelled after {{duration}}',
          {
            duration
          }
        )
      : translate('research.notebook.finding.outcome.cancelled', 'Cancelled')
  }
  if (kind === 'Failed') {
    return duration
      ? translate('research.notebook.finding.outcome.failedAfter', 'Failed after {{duration}}', {
          duration
        })
      : translate('research.notebook.finding.outcome.failed', 'Failed')
  }
  return duration
    ? translate(
        'research.notebook.finding.outcome.exitedAfter',
        'Exited with code {{code}} after {{duration}}',
        { code, duration }
      )
    : translate('research.notebook.finding.outcome.exited', 'Exited with code {{code}}', { code })
}

const OPENS_WITH_PATH = /^\S*[./]/u
/** Upper-cases the first letter, unless the text opens with a Run's name or a file name. */
export function sentence(text: string, names: readonly string[]): string {
  const trimmed = text.trim()
  return !trimmed || OPENS_WITH_PATH.test(trimmed) || names.some((name) => trimmed.startsWith(name))
    ? trimmed
    : `${trimmed[0]?.toUpperCase() ?? ''}${trimmed.slice(1)}`
}
