import { translate } from '@/i18n/i18n'
import type { ResearchFinding } from '../../../../shared/research/research-quality-findings'
import { ruleTitle, type FindingPresentation } from './research-finding-rule-titles'

export type { FindingPresentation }

/** The one action that resolves a finding, beside Ask agent and Dismiss. */
export type FindingFix = 'mark-failed' | 'choose-baseline' | 'open-writing'

/**
 * A plain-language title and summary for a finding; rule IDs, PIDs and Run references stay out of
 * it (see `findingIdentifiers`). Agent and user findings are already prose and keep their text.
 */
export function findingPresentation(
  finding: ResearchFinding,
  runName: (reference: string) => string
): FindingPresentation {
  if (finding.source !== 'rule') {
    return { title: finding.text, summary: null }
  }
  const names = finding.runs.map(runName)
  const text = finding.runs.reduce(
    (current, reference) => current.replaceAll(reference, runName(reference)),
    finding.text
  )
  return (
    ruleTitle(
      { ...finding, text },
      names[0] ?? translate('research.notebook.finding.aRun', 'a Run'),
      names
    ) ?? {
      title: finding.text,
      summary: null
    }
  )
}

/** The check and finding IDs, for a tooltip; never the visible text. */
export function findingIdentifiers(finding: ResearchFinding): string {
  return translate('research.notebook.finding.identifiers', 'Check {{check}} · {{id}}', {
    check: finding.check,
    id: finding.id
  })
}

export function findingFix(finding: ResearchFinding): FindingFix | null {
  switch (finding.check) {
    case 'run.harness-exited':
      return 'mark-failed'
    case 'compare.baseline-missing':
      return 'choose-baseline'
    case 'claims.mismatch':
    case 'claims.missing-evidence':
    case 'claims.stale':
      return 'open-writing'
    default:
      return null
  }
}
