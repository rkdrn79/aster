import { translate } from '@/i18n/i18n'
import type {
  WritingCheckResult,
  WritingCheckSection,
  WritingFinding,
  WritingSectionRole
} from '../../../../shared/research/research-writing-results'
import type { WritingFixFinding } from './research-writing-agent-prompts'

export type WritingFindingSeverity = 'error' | 'warning' | 'note'

export type WritingFindingRow = {
  /** Stable across re-checks of unchanged text, for list keys. */
  key: string
  severity: WritingFindingSeverity
  finding: WritingFinding
}

export type WritingCheckGroup = {
  key: string
  title: string
  role: WritingSectionRole
  file: string
  line: number
  /** Errors and warnings, errors first, each by line. */
  findings: WritingFindingRow[]
  notes: WritingFindingRow[]
  counts: { errors: number; warnings: number; notes: number }
  score: number | null
}

/** A section's role in the interface language. */
export function writingRoleLabel(role: WritingSectionRole): string {
  switch (role) {
    case 'abstract':
      return translate('research.writing.skeleton.section.abstract', 'Abstract')
    case 'intro':
      return translate('research.writing.skeleton.section.intro', 'Introduction')
    case 'related':
      return translate('research.writing.skeleton.section.related', 'Related work')
    case 'background':
      return translate('research.writingCheck.role.background', 'Background')
    case 'method':
      return translate('research.writing.skeleton.section.method', 'Method')
    case 'experiments':
      return translate('research.writing.skeleton.section.experiments', 'Experiments')
    case 'conclusion':
      return translate('research.writingCheck.role.conclusion', 'Conclusion')
    case 'appendix':
      return translate('research.writingCheck.role.appendix', 'Appendix')
    case 'body':
      return translate('research.writingCheck.role.body', 'Text')
  }
}

function errorsText(count: number): string {
  return translate('research.writingCheck.errors', '{{count}} errors', {
    count,
    defaultValue_one: '{{count}} error'
  })
}

function warningsText(count: number): string {
  return translate('research.writingCheck.warnings', '{{count}} warnings', {
    count,
    defaultValue_one: '{{count}} warning'
  })
}

/** `2 errors · 5 warnings` in the Writing header, `Check` before a check has run. */
export function writingCheckChipText(result: WritingCheckResult | null): string {
  if (!result) {
    return translate('research.writingCheck.chip', 'Check')
  }
  const { errors, warnings } = result.summary
  if (!errors && !warnings) {
    return translate('research.writingCheck.passed', 'Check passed')
  }
  return [errors ? errorsText(errors) : null, warnings ? warningsText(warnings) : null]
    .filter(Boolean)
    .join(' · ')
}

function byLine(left: WritingFindingRow, right: WritingFindingRow): number {
  return (
    left.finding.line - right.finding.line ||
    (left.finding.column ?? 0) - (right.finding.column ?? 0)
  )
}

function rows(section: WritingCheckSection, severity: WritingFindingSeverity): WritingFindingRow[] {
  const list =
    severity === 'error'
      ? section.errors
      : severity === 'warning'
        ? section.warnings
        : section.notes
  const seen = new Map<string, number>()
  return list
    .map((finding) => {
      const base = `${severity}:${finding.code}:${finding.file}:${finding.line}:${finding.column ?? ''}`
      const repeat = seen.get(base) ?? 0
      seen.set(base, repeat + 1)
      return { key: `${base}:${repeat}`, severity, finding }
    })
    .sort(byLine)
}

/** Sections in document order, those without findings or notes left out. */
export function writingCheckGroups(result: WritingCheckResult): WritingCheckGroup[] {
  return result.sections
    .map((section, index) => ({
      key: `${section.file}:${section.line}:${index}`,
      title: section.title || writingRoleLabel(section.role),
      role: section.role,
      file: section.file,
      line: section.line,
      findings: [...rows(section, 'error'), ...rows(section, 'warning')],
      notes: rows(section, 'note'),
      counts: {
        errors: section.errors.length,
        warnings: section.warnings.length,
        notes: section.notes.length
      },
      score: section.score
    }))
    .filter((group) => group.findings.length || group.notes.length)
}

/** What "Ask Writing agent to fix" sends: every error, then every warning. */
export function writingFixFindings(result: WritingCheckResult): {
  findings: WritingFixFinding[]
  total: number
} {
  const errors = result.sections.flatMap((section) =>
    section.errors.map((finding): WritingFixFinding => ({ ...finding, severity: 'error' }))
  )
  const warnings = result.sections.flatMap((section) =>
    section.warnings.map((finding): WritingFixFinding => ({ ...finding, severity: 'warning' }))
  )
  const findings = [...errors, ...warnings]
  return { findings, total: findings.length }
}

/** `paper/main.tex:52`, the location a row jumps to. */
export function findingLocation(finding: WritingFinding): string {
  return `${finding.file}:${finding.line}`
}

/** `2 errors · 5 warnings · 1 note`, as the drawer's summary line reads. */
export function writingCheckSummaryText(summary: WritingCheckResult['summary']): string {
  return [
    errorsText(summary.errors),
    warningsText(summary.warnings),
    translate('research.writingCheck.notes', '{{count}} notes', {
      count: summary.notes,
      defaultValue_one: '{{count}} note'
    })
  ].join(' · ')
}

/** One finding as plain text: location, code, what is wrong, and the fix when there is one. */
export function writingFindingText(row: WritingFindingRow): string {
  const { finding } = row
  const span = finding.span ? ` "${finding.span}"` : ''
  const fix = finding.fix ? `\n  ${finding.fix}` : ''
  return `${findingLocation(finding)} ${row.severity} ${finding.code}${span}: ${finding.message}${fix}`
}

/** The groups' errors and warnings (notes too when asked) as a list to paste into a message or a note. */
export function writingFindingsText(
  groups: readonly WritingCheckGroup[],
  includeNotes = false
): string {
  const lines: string[] = []
  for (const group of groups) {
    const shown = includeNotes ? [...group.findings, ...group.notes] : group.findings
    if (shown.length === 0) {
      continue
    }
    lines.push(`## ${group.title}`, ...shown.map((row) => `- ${writingFindingText(row)}`), '')
  }
  return lines.join('\n').trimEnd()
}
