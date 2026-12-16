import { translate } from '@/i18n/i18n'
import type { ComparisonCondition } from '../../../../shared/research/research-run-manifest'

type ConditionResult = { condition: ComparisonCondition; reasons: string[] }

/** The condition names `compareRecordedConditions` reports, in the person's language. */
export function conditionReasonLabel(reason: string): string {
  switch (reason) {
    case 'metric unit':
      return translate('research.comparison.reason.unit', 'metric unit')
    case 'metric aggregation':
      return translate('research.comparison.reason.aggregation', 'metric aggregation')
    case 'metric direction':
      return translate('research.comparison.reason.direction', 'metric direction')
    case 'dataset':
      return translate('research.comparison.reason.dataset', 'dataset')
    case 'dataset version':
      return translate('research.comparison.reason.datasetVersion', 'dataset version')
    case 'split':
      return translate('research.comparison.reason.split', 'split')
    case 'evaluator version':
      return translate('research.comparison.reason.evaluator', 'evaluator version')
    default:
      return reason
  }
}

function reasonList(reasons: readonly string[]): string {
  return reasons.map(conditionReasonLabel).join(', ')
}

/**
 * A few words on whether runs compare fairly on one metric; null when nothing needs saying.
 * `quietIfUnrecorded` keeps per-row notes silent when no run recorded its conditions at all;
 * `omitUnrecorded` leaves unrecorded conditions to one table-level `unrecordedConditionsNote`.
 */
export function comparabilityNote(
  result: ConditionResult,
  missingInSomeRuns: boolean,
  {
    quietIfUnrecorded = false,
    omitUnrecorded = false
  }: { quietIfUnrecorded?: boolean; omitUnrecorded?: boolean } = {}
): string | null {
  if (result.condition === 'different') {
    return translate('research.comparison.cantCompare', "Can't compare: different {{reasons}}", {
      reasons: reasonList(result.reasons)
    })
  }
  if (missingInSomeRuns) {
    return translate('research.comparison.missingInSome', 'Missing in some runs')
  }
  if (result.condition !== 'unknown' || omitUnrecorded) {
    return null
  }
  if (result.reasons.length > 0 && result.reasons.length <= 2) {
    return translate('research.comparison.notRecorded', 'Not recorded: {{reasons}}', {
      reasons: reasonList(result.reasons)
    })
  }
  return quietIfUnrecorded
    ? null
    : translate('research.comparison.conditionsNotRecorded', 'Conditions not recorded')
}

/** What no run recorded across every compared metric, said once instead of under each row. */
export function unrecordedConditionsNote(results: ConditionResult[]): string | null {
  const reasons = [
    ...new Set(
      results.filter((result) => result.condition === 'unknown').flatMap((result) => result.reasons)
    )
  ]
  if (!reasons.length) {
    return null
  }
  const more =
    reasons.length > 3
      ? translate('research.comparison.andMore', ' and {{count}} more', {
          count: reasons.length - 3
        })
      : ''
  return `${translate('research.comparison.notRecorded', 'Not recorded: {{reasons}}', {
    reasons: reasonList(reasons.slice(0, 3))
  })}${more}`
}
