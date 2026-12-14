// One `## ` section of a guide, so an agent can read the part its task needs without the
// whole guide overflowing its tool output.

const FENCE = /^\s*(```|~~~)/

export function normalizeHeading(value: string): string {
  return value.replace(/`/g, '').trim().toLowerCase()
}

type Heading = { title: string; line: number }

function sectionHeadings(lines: readonly string[]): Heading[] {
  const headings: Heading[] = []
  let inFence = false
  lines.forEach((line, index) => {
    if (FENCE.test(line)) {
      inFence = !inFence
      return
    }
    if (!inFence && line.startsWith('## ')) {
      headings.push({ title: line.slice(3).trim(), line: index })
    }
  })
  return headings
}

/** The `## ` headings of a guide, in order. */
export function guideSectionTitles(markdown: string): string[] {
  return sectionHeadings(markdown.split('\n')).map((heading) => heading.title)
}

/**
 * The section whose heading matches `requested` (case and backticks ignored; an exact match wins
 * over a prefix), from its heading to the next `## ` heading. Null when no heading matches.
 */
export function guideSection(markdown: string, requested: string): string | null {
  const lines = markdown.split('\n')
  const headings = sectionHeadings(lines)
  const wanted = normalizeHeading(requested)
  if (!wanted) {
    return null
  }
  const titles = headings.map((heading) => normalizeHeading(heading.title))
  const exact = titles.indexOf(wanted)
  const index = exact !== -1 ? exact : titles.findIndex((title) => title.startsWith(wanted))
  if (index < 0) {
    return null
  }
  const end = headings[index + 1]?.line ?? lines.length
  return `${lines.slice(headings[index].line, end).join('\n').trimEnd()}\n`
}

/** A guide up to this size (about 5k tokens) prints whole: compact guides, such as orchestration's
 *  safety floor, are written to be read in one piece. */
export const WHOLE_GUIDE_MAX_CHARS = 20_000
const OPENING_MAX_CHARS = 2_500
// Why: these rules must reach an agent that reads only the contents list.
const SECTIONS_PRINTED_WITH_CONTENTS = new Set(['token discipline'])

export type GuideContentsEntry = { title: string; chars: number; command: string }

function frontmatterEnd(lines: readonly string[]): number {
  if (lines[0] !== '---') {
    return 0
  }
  const close = lines.indexOf('---', 1)
  return close === -1 ? 0 : close + 1
}

/** A heading as one shell argument; matching ignores backticks, so they are dropped. */
export function quoteHeading(title: string): string {
  const plain = title.replace(/`/g, '')
  if (/^[\w.,:/+-]+$/.test(plain)) {
    return plain
  }
  if (/^[\w .,:;()/+&'-]+$/.test(plain)) {
    return `"${plain}"`
  }
  return `'${plain.replace(/'/g, `'\\''`)}'`
}

function shortenedOpening(text: string): string {
  if (text.length <= OPENING_MAX_CHARS) {
    return text
  }
  const cut = text.lastIndexOf('\n\n', OPENING_MAX_CHARS)
  return `${text.slice(0, cut > 0 ? cut : OPENING_MAX_CHARS).trimEnd()}\n\n[Opening shortened; --full prints it whole.]`
}

/**
 * What `skills get <topic>` prints for a long guide: its frontmatter and opening, then each `## `
 * section's size with the command that prints it. Null for a guide short enough to print whole.
 */
export function guideContents(
  markdown: string,
  commandPrefix: string
): { text: string; sections: GuideContentsEntry[] } | null {
  const lines = markdown.split('\n')
  const headings = sectionHeadings(lines)
  if (markdown.length <= WHOLE_GUIDE_MAX_CHARS || headings.length === 0) {
    return null
  }
  const sections = headings.map((heading, index) => {
    const end = headings[index + 1]?.line ?? lines.length
    return {
      title: heading.title,
      chars: lines.slice(heading.line, end).join('\n').trimEnd().length + 1,
      command: `${commandPrefix} --section ${quoteHeading(heading.title)}`
    }
  })
  const start = frontmatterEnd(lines)
  const frontmatter = lines.slice(0, start).join('\n')
  const opening = shortenedOpening(lines.slice(start, headings[0].line).join('\n').trim())
  const width = Math.max(...sections.map((section) => section.chars.toLocaleString('en-US').length))
  const printed = headings
    .filter((heading) => SECTIONS_PRINTED_WITH_CONTENTS.has(normalizeHeading(heading.title)))
    .map((heading) => guideSection(markdown, heading.title)?.trimEnd() ?? '')
    .filter((section) => section.length > 0)
  const text = [
    ...(frontmatter ? [frontmatter, ''] : []),
    ...(opening ? [opening, ''] : []),
    ...printed.flatMap((section) => [section, '']),
    '## Contents',
    '',
    `This guide is ${markdown.length.toLocaleString('en-US')} characters, so only its contents are printed. Print the sections your task needs (sizes in characters):`,
    '',
    ...sections.map(
      (section) => `  ${section.chars.toLocaleString('en-US').padStart(width)}  ${section.command}`
    ),
    '',
    `The whole guide: ${commandPrefix} --full`
  ].join('\n')
  return { text: `${text}\n`, sections }
}
