import { translate } from '@/i18n/i18n'
import type { ResearchFinding } from '../../../../shared/research/research-quality-findings'
import { sentence } from './research-finding-outcome-text'
import type { FindingPresentation } from './research-finding-rule-titles'

const CLAIM_TEXT = /^Claim (\S+) "([\s\S]*)": ([\s\S]*)$/u
const TOO_FEW_SEEDS = /^(\d+) Runs? with this config apart from the seed; the brief asks for (\d+)/u

function claimParts(
  finding: ResearchFinding,
  names: readonly string[]
): { id: string; reasons: string | null } {
  const match = CLAIM_TEXT.exec(finding.text)
  const fromEvidence = finding.evidence.find((item) => item?.kind === 'claim')
  const id =
    match?.[1] ??
    (fromEvidence?.kind === 'claim' ? fromEvidence.claim : null) ??
    translate('research.notebook.finding.claimNoId', 'without an ID')
  return { id, reasons: match?.[3] ? sentence(match[3], names) : null }
}

/** Titles for the baseline, comparison, output and claim checks; `text` is the finding's own words. */
export function comparisonRuleTitle(
  finding: ResearchFinding,
  run: string,
  names: readonly string[],
  text: string
): FindingPresentation | null {
  switch (finding.check) {
    case 'compare.baseline-missing':
      return finding.text.includes('names no baseline')
        ? {
            title: translate(
              'research.notebook.finding.noBaseline',
              'No baseline to compare against'
            ),
            summary: translate(
              'research.notebook.finding.noBaselineSummary',
              'Rule checks and Run summaries compare every Run with the baseline you choose.'
            )
          }
        : {
            title: translate(
              'research.notebook.finding.baselineNotFound',
              'The baseline Run cannot be found'
            ),
            summary: text
          }
    case 'compare.condition-mismatch':
      return {
        title: translate(
          'research.notebook.finding.conditionMismatch',
          'Run {{run}} is not comparable with the baseline',
          { run }
        ),
        summary: text
      }
    case 'compare.condition-unknown':
      return {
        title: translate(
          'research.notebook.finding.conditionUnknown',
          'Unclear whether {{run}} is comparable with the baseline',
          { run }
        ),
        summary: text
      }
    case 'compare.step-mismatch':
      return {
        title: translate(
          'research.notebook.finding.stepMismatch',
          'Run {{run}} trained for a different number of steps',
          { run }
        ),
        summary: text
      }
    case 'output.sample-mismatch':
      return {
        title: translate(
          'research.notebook.finding.sampleMismatch',
          'Run {{run}} was evaluated on different samples',
          { run }
        ),
        summary: text
      }
    case 'stats.too-few-seeds': {
      const seeds = TOO_FEW_SEEDS.exec(finding.text)
      const count = Number(seeds?.[1])
      return {
        title: translate('research.notebook.finding.tooFewSeeds', 'Too few seeds for {{run}}', {
          run
        }),
        summary: seeds
          ? translate(
              'research.notebook.finding.tooFewSeedsSummary',
              'Only {{count}} seeds of this config so far; the plan asks for {{wanted}}',
              {
                count,
                wanted: seeds[2],
                defaultValue_one:
                  'Only {{count}} seed of this config so far; the plan asks for {{wanted}}'
              }
            )
          : text
      }
    }
    case 'claims.mismatch': {
      const claim = claimParts(finding, names)
      return {
        title: translate(
          'research.notebook.finding.claimMismatch',
          "Claim {{id}} doesn't match its evidence",
          { id: claim.id }
        ),
        summary: claim.reasons
      }
    }
    case 'claims.missing-evidence': {
      const claim = claimParts(finding, names)
      return {
        title: translate(
          'research.notebook.finding.claimNoEvidence',
          'Claim {{id}} has no usable evidence',
          { id: claim.id }
        ),
        summary: claim.reasons
      }
    }
    case 'claims.stale':
      return {
        title: translate('research.notebook.finding.claimStale', 'Claim {{id}} is stale', {
          id: claimParts(finding, names).id
        }),
        summary: translate(
          'research.notebook.finding.claimStaleSummary',
          "The Run's metrics changed after the claim was recorded"
        )
      }
    default:
      return null
  }
}
