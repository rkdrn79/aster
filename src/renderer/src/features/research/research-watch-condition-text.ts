import { translate } from '@/i18n/i18n'
import { parseResearchWatchConditions } from '../../../../shared/research/research-run-watch-conditions'

/** A `research watch --on` condition in words, e.g. `if it fails` or `loss < 0.3`. */
export function researchWatchConditionText(condition: string): string {
  let parsed
  try {
    ;[parsed] = parseResearchWatchConditions([condition])
  } catch {
    return condition
  }
  switch (parsed?.kind) {
    case 'exit':
      return translate('research.watchCondition.exit', 'when it ends')
    case 'failed':
      return translate('research.watchCondition.failed', 'if it fails')
    case 'succeeded':
      return translate('research.watchCondition.succeeded', 'when it succeeds')
    case 'started':
      return translate('research.watchCondition.started', 'when it starts')
    case 'nan':
      return translate('research.watchCondition.nan', 'on NaN')
    case 'stall':
      return translate('research.watchCondition.stall', 'if silent {{minutes}} min', {
        minutes: parsed.minutes
      })
    case 'metric':
      return `${parsed.metric} ${parsed.op} ${parsed.value}`
    case 'log':
      return translate('research.watchCondition.log', 'on a log match')
    default:
      return condition
  }
}

/** `Watched: if it fails, loss < 0.3`. */
export function researchWatchText(conditions: readonly string[]): string {
  return translate('research.watchCondition.watched', 'Watched: {{conditions}}', {
    conditions: [...new Set(conditions.map(researchWatchConditionText))].join(', ')
  })
}
