import { translate } from '@/i18n/i18n'
import type { ResearchSampleRatingSummary } from '../../../../shared/research/research-sample-ratings'

/** Below this many judgments the counts are labeled a small sample. */
export const SMALL_SAMPLE_N = 10

type PairwiseCounts = NonNullable<ResearchSampleRatingSummary['pairwise']>
type SingleCounts = NonNullable<ResearchSampleRatingSummary['single']>

export function isSmallSample(counts: { n: number } | null): boolean {
  return Boolean(counts && counts.n > 0 && counts.n < SMALL_SAMPLE_N)
}

/** Counts only, from the first Run's side; never a verdict about which Run is better. */
export function pairwiseCountsText(counts: PairwiseCounts | null): string {
  if (!counts?.n) {
    return translate('research.rating.summary.none', 'No ratings yet')
  }
  return [
    translate('research.rating.summary.wins', '{{count}} wins', {
      count: counts.wins,
      defaultValue_one: '{{count}} win'
    }),
    translate('research.rating.summary.ties', '{{count}} ties', {
      count: counts.ties,
      defaultValue_one: '{{count}} tie'
    }),
    translate('research.rating.summary.losses', '{{count}} losses', {
      count: counts.losses,
      defaultValue_one: '{{count}} loss'
    }),
    `n = ${counts.n}`
  ].join(' · ')
}

export function singleCountsText(counts: SingleCounts | null): string {
  if (!counts?.n) {
    return translate('research.rating.summary.none', 'No ratings yet')
  }
  return translate(
    'research.rating.summary.single',
    '{{good}} good · {{bad}} bad · {{unsure}} unsure · n = {{n}}',
    { good: counts.good, bad: counts.bad, unsure: counts.unsure, n: counts.n }
  )
}

export function agreementText(agreement: ResearchSampleRatingSummary['agreement']): string {
  if (!agreement?.overlap || agreement.rate === null) {
    return translate(
      'research.rating.summary.noOverlap',
      'No sample rated by both you and an agent yet'
    )
  }
  return translate(
    'research.rating.summary.agree',
    '{{percent}}% agree on {{count}} shared samples',
    {
      percent: Math.round(agreement.rate * 100),
      count: agreement.overlap,
      defaultValue_one: '{{percent}}% agree on {{count}} shared sample'
    }
  )
}

export function judgeMixedText(summary: ResearchSampleRatingSummary): string | null {
  if (!summary.judgeMixed) {
    return null
  }
  const setups = summary.judges
    .map((judge) => `${[judge.provider, judge.model].filter(Boolean).join(' ')} (n = ${judge.n})`)
    .join(', ')
  return translate(
    'research.rating.summary.judgeMixed',
    'Judge mixed: agent ratings come from {{count}} judge setups ({{setups}}); model, prompt or rubric differ.',
    { count: summary.judges.length, setups }
  )
}

export function topTagsText(tags: Record<string, number>, limit = 5): string | null {
  const top = Object.entries(tags)
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
  return top.length ? top.map(([tag, count]) => `${tag} ${count}`).join(' · ') : null
}
