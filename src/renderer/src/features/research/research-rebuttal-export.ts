// Every reply of a rebuttal as one document to post or keep: the general response, then the reply
// to each reviewer (and each later round), with its characters against the limit, in Markdown for
// OpenReview and GitHub or plain text for any other box. A reply that is not ready, is over its
// limit or has no draft is flagged in the file, never left out.
import { getIntlLocale, translate } from '@/i18n/i18n'
import {
  assembleAllReplies,
  assembleGeneralResponse,
  sharedClusters
} from '../../../../research-harness/research-rebuttal-assemble.mjs'
import type { RebuttalBundle } from '../../../../research-harness/research-rebuttal-model.mjs'
import {
  charsOverLimit,
  type RebuttalCharLimit
} from '../../../../research-harness/research-rebuttal-venues.mjs'
import { safeDownloadName } from './research-save-to-computer'

export type RebuttalExportFormat = 'markdown' | 'text'

/** One thing a person should look at before posting what was exported. */
export type RebuttalExportIssue = {
  /** `general`, or the reviewer id (`R1`). */
  target: string
  /** What the heading calls it: "General response", "Reply to Reviewer Xy12 (R1)". */
  title: string
  overBy: number
  /** Answers (A1, A2…) or shared groups whose status is not Ready. */
  notReady: string[]
  /** Concerns with no reply written yet (point or group ids). */
  missing: string[]
}

export type RebuttalExport = {
  text: string
  fileName: string
  /** Replies in the file, the general response included. */
  count: number
  issues: RebuttalExportIssue[]
}

const EXTENSION: Record<RebuttalExportFormat, string> = { markdown: 'md', text: 'txt' }

function formatNumber(value: number): string {
  return value.toLocaleString(getIntlLocale())
}

/** The file name for a rebuttal's replies: `<name>-replies.md`, safe on every platform. */
export function rebuttalExportFileName(name: string, format: RebuttalExportFormat): string {
  return `${safeDownloadName(name, 'rebuttal')}-replies.${EXTENSION[format]}`
}

function issueLine(issue: RebuttalExportIssue): string {
  const parts: string[] = []
  if (issue.overBy > 0) {
    parts.push(
      translate('research.rebuttal.export.issueOver', '{{chars}} characters over the limit', {
        chars: formatNumber(issue.overBy)
      })
    )
  }
  if (issue.missing.length) {
    parts.push(
      translate('research.rebuttal.export.issueMissing', 'no reply written for {{items}}', {
        items: issue.missing.join(', ')
      })
    )
  }
  if (issue.notReady.length) {
    parts.push(
      translate('research.rebuttal.export.issueNotReady', 'not marked Ready: {{items}}', {
        items: issue.notReady.join(', ')
      })
    )
  }
  return `${issue.title}: ${parts.join('; ')}`
}

/** What each issue says in the file and in the toast, one line per reply. */
export function rebuttalExportIssueLines(issues: readonly RebuttalExportIssue[]): string[] {
  return issues.map(issueLine)
}

function statusOf(bundle: RebuttalBundle, clusterId: string | null): string | null {
  if (!clusterId) {
    return null
  }
  return bundle.clusters.find((cluster) => cluster.id === clusterId)?.status ?? null
}

function characters(chars: number, { limit, perComment }: RebuttalCharLimit): string {
  if (limit === null) {
    return translate('research.rebuttal.meter.chars', '{{chars}} characters', {
      chars: formatNumber(chars)
    })
  }
  return perComment
    ? translate(
        'research.rebuttal.export.charactersPerComment',
        '{{chars}} characters, up to {{limit}} per comment',
        { chars: formatNumber(chars), limit: formatNumber(limit) }
      )
    : translate('research.rebuttal.export.characters', '{{chars}} / {{limit}} characters', {
        chars: formatNumber(chars),
        limit: formatNumber(limit)
      })
}

/** Builds the document for `bundle`; null when nothing is written to export. */
export function buildRebuttalExport(
  bundle: RebuttalBundle,
  format: RebuttalExportFormat,
  now: Date = new Date()
): RebuttalExport | null {
  const { meta } = bundle
  const replies = assembleAllReplies(bundle)
  const general = assembleGeneralResponse(bundle)
  const shared = sharedClusters(bundle)
  const hasGeneral = shared.length > 0 || Boolean(general.text.trim())
  const sections: {
    title: string
    target: string
    chars: number
    rule: RebuttalCharLimit
    text: string
  }[] = []
  const issues: RebuttalExportIssue[] = []

  if (hasGeneral) {
    const title = translate('research.rebuttal.assemble.general', 'General response')
    sections.push({
      title,
      target: 'general',
      chars: general.chars,
      rule: general,
      text: general.text
    })
    const notReady = shared
      .filter(({ cluster }) => cluster.status !== 'done')
      .map(({ label }) => label)
    if (general.over || general.missing.length || notReady.length) {
      issues.push({
        target: 'general',
        title,
        overBy: charsOverLimit(general.chars, general),
        notReady,
        missing: general.missing
      })
    }
  }
  for (const reply of replies) {
    const named = `${reply.name}${reply.name === reply.reviewer ? '' : ` (${reply.reviewer})`}`
    const base = translate('research.rebuttal.assemble.replyTo', 'Reply to {{name}}', {
      name: named
    })
    const title =
      reply.round > 1
        ? `${base} · ${translate('research.rebuttal.assemble.round', 'round {{round}}', { round: reply.round })}`
        : base
    sections.push({
      title,
      target: reply.reviewer,
      chars: reply.chars,
      rule: reply,
      text: reply.text
    })
    const notReady = reply.answers
      .filter((answer) => statusOf(bundle, answer.cluster) !== 'done')
      .map((answer) => answer.label)
    if (reply.over || reply.missing.length || notReady.length) {
      issues.push({
        target: reply.reviewer,
        title,
        overBy: charsOverLimit(reply.chars, reply),
        notReady,
        missing: reply.missing
      })
    }
  }
  if (!sections.some((section) => section.text.trim())) {
    return null
  }

  const markdown = format === 'markdown'
  const name = meta.name
  const header = [
    markdown ? `# ${name}` : name,
    [
      meta.venue || null,
      meta.forum || null,
      translate('research.rebuttal.export.exported', 'Exported {{date}}', {
        date: now.toLocaleDateString(getIntlLocale(), {
          year: 'numeric',
          month: 'short',
          day: 'numeric'
        })
      })
    ]
      .filter(Boolean)
      .join(' · ')
  ]
  const lines: string[] = [header.join(markdown ? '\n\n' : '\n')]
  if (issues.length) {
    const heading = translate(
      'research.rebuttal.export.needsAttention',
      'Look at these before you post'
    )
    const bullets = rebuttalExportIssueLines(issues).map((line) => `- ${line}`)
    lines.push(
      markdown ? [`**${heading}**`, ...bullets].join('\n') : [`${heading}:`, ...bullets].join('\n')
    )
  }
  for (const section of sections) {
    const meter = characters(section.chars, section.rule)
    lines.push(
      markdown
        ? `---\n\n## ${section.title}\n\n_${meter}_\n\n${section.text}`
        : `${'='.repeat(60)}\n${section.title} (${meter})\n${'='.repeat(60)}\n\n${section.text}`
    )
  }
  return {
    text: `${lines.join('\n\n')}\n`,
    fileName: rebuttalExportFileName(name, format),
    count: sections.length,
    issues
  }
}
