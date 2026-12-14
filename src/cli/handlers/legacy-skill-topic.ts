import { CLI_NAME } from '../../shared/product-brand'
import { RuntimeClientError } from '../runtime-client'
import type { BundledSkillGuide, LegacyGuideTopic } from './bundled-skill-guide-table'
import { guideSection, normalizeHeading, quoteHeading } from './skill-guide-section'

type LegacySection = LegacyGuideTopic['sections'][number]

export type LegacyTopicAnswer = {
  markdown: string
  target: { guide: string; section?: string; reference?: string } | null
}

function commandFor(entry: LegacySection): string {
  const base = `${CLI_NAME} skills get ${entry.guide}`
  if (entry.reference) {
    return `${base} --reference ${entry.reference}`
  }
  return entry.section ? `${base} --section ${quoteHeading(entry.section)}` : base
}

function redirectText(topic: LegacyGuideTopic): string {
  const width = Math.max(...topic.sections.map((entry) => entry.heading.length))
  return [
    `${topic.summary}`,
    '',
    'Skills:',
    ...topic.replacedBy.map((name) => `  ${CLI_NAME} skills get ${name}`),
    '',
    `Old sections (still answered by \`${CLI_NAME} skills get ${topic.name} --section <heading>\`):`,
    ...topic.sections.map((entry) => `  ${entry.heading.padEnd(width)}  ${commandFor(entry)}`)
  ].join('\n')
}

function matchSection(topic: LegacyGuideTopic, requested: string): LegacySection | null {
  const wanted = normalizeHeading(requested)
  if (!wanted) {
    return null
  }
  return (
    topic.sections.find((entry) => normalizeHeading(entry.heading) === wanted) ??
    topic.sections.find((entry) => normalizeHeading(entry.heading).startsWith(wanted)) ??
    null
  )
}

/** What a retired topic prints: the new home of one old section, or a map of every old section. */
export function answerLegacyTopic(
  topic: LegacyGuideTopic,
  guides: readonly Pick<BundledSkillGuide, 'name' | 'markdown' | 'references'>[],
  requestedSection: string | null
): LegacyTopicAnswer {
  if (requestedSection === null) {
    return { markdown: `${redirectText(topic)}\n`, target: null }
  }
  const entry = matchSection(topic, requestedSection)
  if (!entry) {
    throw new RuntimeClientError(
      'invalid_argument',
      `No section "${requestedSection}" in ${topic.name}. ${topic.summary}\n${redirectText(topic)}`
    )
  }
  const guide = guides.find((candidate) => candidate.name === entry.guide)
  const body = entry.reference
    ? guide?.references.find((reference) => reference.name === entry.reference)?.markdown
    : entry.section
      ? guideSection(guide?.markdown ?? '', entry.section)
      : guide?.markdown
  if (!body) {
    throw new RuntimeClientError(
      'invalid_argument',
      `${topic.name} section "${entry.heading}" moved to ${commandFor(entry)}, which this build cannot read.`
    )
  }
  return {
    markdown: `[${topic.name} was split; this is \`${commandFor(entry)}\`]\n\n${body}`,
    target: {
      guide: entry.guide,
      ...(entry.section ? { section: entry.section } : {}),
      ...(entry.reference ? { reference: entry.reference } : {})
    }
  }
}
