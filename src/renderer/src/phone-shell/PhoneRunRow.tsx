import { translate } from '@/i18n/i18n'
import type { ResearchRunExecutionState } from '../../../shared/research/research-run-manifest'
import { formatRunMetric, type PhoneRunSummary } from './phone-run-summaries'
import { formatPhoneTimeAgo } from './phone-time-ago'
import { PhoneRow, PhoneStatusPill, type PhoneStatusTone } from './PhoneListLayout'

/** A pill only for states worth a glance; a finished Run reads as finished from its age. */
export function runStatePill(
  state: ResearchRunExecutionState
): { label: string; tone: PhoneStatusTone } | null {
  switch (state) {
    case 'running':
      return { label: translate('web.phone.run.pillRunning', 'Running'), tone: 'working' }
    case 'failed':
      return { label: translate('web.phone.run.pillFailed', 'Failed'), tone: 'danger' }
    case 'cancelled':
      return { label: translate('web.phone.run.pillCancelled', 'Cancelled'), tone: 'neutral' }
    case 'succeeded':
    case 'unknown':
      return null
  }
}

export function PhoneRunRow({
  summary,
  now,
  context,
  leading,
  onOpen
}: {
  summary: PhoneRunSummary
  now: number
  /** What the muted line names first: the Experiment, or its project and Experiment. */
  context: string
  /** A glyph for lists that mix Runs with other rows. */
  leading?: React.ReactNode
  onOpen: () => void
}): React.JSX.Element {
  const { run, keyMetric } = summary
  const pill = runStatePill(run.state)
  return (
    <PhoneRow
      onClick={onOpen}
      leading={leading}
      title={run.name || run.id}
      subtitle={[
        context,
        keyMetric ? formatRunMetric(keyMetric) : null,
        summary.at > 0 ? formatPhoneTimeAgo(summary.at, now) : null
      ]
        .filter(Boolean)
        .join(' · ')}
      trailing={pill ? <PhoneStatusPill tone={pill.tone}>{pill.label}</PhoneStatusPill> : null}
    />
  )
}
