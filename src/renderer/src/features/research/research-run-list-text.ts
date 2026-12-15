import { getIntlLocale, translate } from '@/i18n/i18n'
import type { ResearchMetricSourceHealth } from './ResearchRunInspector'
import type { ResearchRunSort } from './research-run-list-sort'
import { researchRunStatusLabel } from './research-run-status-label'

function sourceProblemText(state: ResearchMetricSourceHealth['state']): string | null {
  switch (state) {
    case 'checking':
      return translate('research.runs.source.checking', 'reading…')
    case 'cached':
      return translate('research.runs.source.cached', "couldn't refresh")
    case 'unavailable':
      return translate('research.runs.source.unavailable', 'metrics unavailable')
    case 'identity-mismatch':
      return translate('research.runs.source.changed', 'metrics file changed')
    case 'connected':
      return null
  }
}

export const RUN_STATUS_FILTERS = [
  'all',
  'unknown',
  'running',
  'succeeded',
  'failed',
  'cancelled'
] as const

export function statusFilterLabel(value: string): string {
  switch (value) {
    case 'unknown':
    case 'running':
    case 'succeeded':
    case 'failed':
    case 'cancelled':
      return researchRunStatusLabel(value)
    default:
      return translate('research.runs.allStatuses', 'All statuses')
  }
}

/** The order as one word, for the filter button's tooltip: `sorted by name`. */
export function sortWord(sort: ResearchRunSort): string {
  switch (sort) {
    case 'newest':
      return translate('research.runs.sortWord.newest', 'newest')
    case 'name':
      return translate('research.runs.sortWord.name', 'name')
    case 'status':
      return translate('research.runs.sortWord.status', 'status')
    case 'metric':
      return translate('research.runs.sortWord.metric', 'metric')
  }
}

export function sortLabel(sort: ResearchRunSort): string {
  switch (sort) {
    case 'newest':
      return translate('research.runs.sort.newest', 'Newest first')
    case 'name':
      return translate('research.runs.sort.name', 'Name')
    case 'status':
      return translate('research.runs.sort.status', 'Status')
    case 'metric':
      return translate('research.runs.sort.metric', 'Primary metric, best first')
  }
}

/** How the last metrics read went; when a Run has no known status, when it was last read. */
export function sourceSummary(
  health: ResearchMetricSourceHealth | undefined,
  statusKnown: boolean
): string | null {
  const problem = health ? sourceProblemText(health.state) : null
  if (problem) {
    return problem
  }
  return !statusKnown && health?.observedAt
    ? translate('research.runs.source.updated', 'updated {{time}}', {
        time: new Date(health.observedAt).toLocaleTimeString(getIntlLocale())
      })
    : null
}
