import { translate } from '@/i18n/i18n'
import {
  skeletonAwaitsPerson,
  WRITING_SKELETON_REQUIRED_LINES,
  type WritingSkeleton
} from '../../../../shared/research/research-writing-results'
import { writingSectionName } from './research-writing-agent-guide'

// What the skeleton card shows and when the person can confirm it.

export type SkeletonField = {
  key: string
  label: string
  /** What the line must say, from the guide's skeleton format. */
  hint: string
  required: boolean
}

/** What each skeleton line is called on the card; a key the card does not know reads as itself. */
function fieldLabel(key: string): string {
  switch (key) {
    case 'GAP':
      return translate('research.writing.skeleton.field.gap', 'Gap')
    case 'WHY-NOT':
      return translate('research.writing.skeleton.field.whyNot', 'Why not')
    case 'INSIGHT':
      return translate('research.writing.skeleton.field.insight', 'Insight')
    case 'APPROACH':
      return translate('research.writing.skeleton.field.approach', 'Approach')
    case 'EVIDENCE':
      return translate('research.writing.skeleton.field.evidence', 'Evidence')
    case 'BUDGET':
      return translate('research.writing.skeleton.field.budget', 'Length budget')
    case 'CONTEXT':
      return translate('research.writing.skeleton.field.context', 'Context')
    case 'LOSES':
      return translate('research.writing.skeleton.field.loses', 'Where it loses')
    case 'TERM':
      return translate('research.writing.skeleton.field.term', 'Term')
    case 'VARIANT':
      return translate('research.writing.skeleton.field.variant', 'Variant')
    case 'CONTRIBUTIONS':
      return translate('research.writing.skeleton.field.contributions', 'Contributions')
    case 'ORDER':
      return translate('research.writing.skeleton.field.order', 'Order')
    case 'OMIT':
      return translate('research.writing.skeleton.field.omit', 'Leave out')
    case 'QUESTIONS':
      return translate('research.writing.skeleton.field.questions', 'Questions')
    default:
      return key.charAt(0) + key.slice(1).toLowerCase().replaceAll('-', ' ')
  }
}

/** What a required line must say, from the guide's skeleton format. */
function fieldHint(key: string): string {
  switch (key) {
    case 'GAP':
      return translate(
        'research.writing.skeleton.hint.gap',
        'Who fails at what, and the number, figure or citation that shows it'
      )
    case 'WHY-NOT':
      return translate(
        'research.writing.skeleton.hint.whyNot',
        'The obvious fix, what it solves, and the mechanism by which it fails'
      )
    case 'INSIGHT':
      return translate(
        'research.writing.skeleton.hint.insight',
        'One sentence: the finding or reframing that explains the gap'
      )
    case 'APPROACH':
      return translate(
        'research.writing.skeleton.hint.approach',
        'What we do, stated as a consequence of the insight'
      )
    case 'EVIDENCE':
      return translate(
        'research.writing.skeleton.hint.evidence',
        '2–3 headline results with numbers and scope, each with a claim'
      )
    default:
      return ''
  }
}

/** The five required lines in order, then any optional lines the skeleton has. */
export function skeletonFields(skeleton: WritingSkeleton): SkeletonField[] {
  const required = WRITING_SKELETON_REQUIRED_LINES.map((key) => ({
    key,
    label: fieldLabel(key),
    hint: fieldHint(key),
    required: true
  }))
  const optional = skeleton.lines
    .filter((line) => !WRITING_SKELETON_REQUIRED_LINES.some((key) => key === line.key))
    .map((line) => ({ key: line.key, label: fieldLabel(line.key), hint: '', required: false }))
  return [...required, ...optional]
}

/** The text of every line as saved. */
export function savedLineTexts(skeleton: WritingSkeleton): Record<string, string> {
  return Object.fromEntries(skeleton.lines.map((line) => [line.key, line.text]))
}

/** The lines the person changed, or null when the card matches the file. */
export function editedLines(
  skeleton: WritingSkeleton,
  drafts: Readonly<Record<string, string>>
): Record<string, string> | null {
  const saved = savedLineTexts(skeleton)
  const changed = Object.entries(drafts).filter(
    ([key, text]) => text.trim() !== (saved[key] ?? '').trim()
  )
  return changed.length ? { ...saved, ...drafts } : null
}

/** Why Confirm is off: the required lines still empty with the card's edits applied. */
export function confirmDisabledReason(
  skeleton: WritingSkeleton,
  drafts: Readonly<Record<string, string>>
): string | null {
  const texts = { ...savedLineTexts(skeleton), ...drafts }
  const empty = WRITING_SKELETON_REQUIRED_LINES.filter((key) => !texts[key]?.trim())
  if (!empty.length) {
    return null
  }
  const names = empty.map((key) => fieldLabel(key))
  const list =
    names.length === 1
      ? names[0]
      : translate('research.writing.skeleton.listAnd', '{{head}} and {{last}}', {
          head: names.slice(0, -1).join(', '),
          last: names.at(-1)
        })
  return translate('research.writing.skeleton.fillIn', 'Fill in {{list}} first.', { list })
}

function updatedTime(skeleton: WritingSkeleton): number {
  const time = skeleton.updatedAt ? Date.parse(skeleton.updatedAt) : Number.NaN
  return Number.isNaN(time) ? 0 : time
}

/**
 * The skeleton the card asks about: the most recently written draft the person was asked to
 * check (the agent's own plans never open the card). A confirmed skeleton the person just
 * confirmed (or opened) stays shown as a one-line row until another draft appears.
 */
export function skeletonToShow(
  skeletons: readonly WritingSkeleton[],
  pinnedPath: string | null
): WritingSkeleton | null {
  const drafts = skeletons
    .filter(skeletonAwaitsPerson)
    .sort((left, right) => updatedTime(right) - updatedTime(left))
  return drafts[0] ?? skeletons.find((skeleton) => skeleton.path === pinnedPath) ?? null
}

/** The section as a person reads it, in the UI language: `Introduction`, `Related work`. */
export function skeletonSectionName(section: string): string {
  switch (section) {
    case 'intro':
      return translate('research.writing.skeleton.section.intro', 'Introduction')
    case 'method':
      return translate('research.writing.skeleton.section.method', 'Method')
    case 'experiments':
      return translate('research.writing.skeleton.section.experiments', 'Experiments')
    case 'abstract':
      return translate('research.writing.skeleton.section.abstract', 'Abstract')
    case 'related':
      return translate('research.writing.skeleton.section.related', 'Related work')
    default: {
      const name = writingSectionName(section)
      return `${name.charAt(0).toUpperCase()}${name.slice(1)}`
    }
  }
}

/** "Introduction skeleton", as the card titles it. */
export function skeletonTitle(skeleton: Pick<WritingSkeleton, 'section'>): string {
  return translate('research.writing.skeleton.title', '{{section}} skeleton', {
    section: skeletonSectionName(skeleton.section)
  })
}
