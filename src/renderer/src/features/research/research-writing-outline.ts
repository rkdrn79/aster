// The section outline and word count of one .tex file, read from its text alone.

export type OutlineCommand = 'part' | 'chapter' | 'section' | 'subsection' | 'subsubsection'

function outlineCommand(name: string | undefined): OutlineCommand | null {
  switch (name) {
    case undefined:
      return null
    case 'part':
    case 'chapter':
    case 'section':
    case 'subsection':
    case 'subsubsection':
      return name
    default:
      return null
  }
}

const LEVELS: Record<OutlineCommand, number> = {
  part: 0,
  chapter: 1,
  section: 2,
  subsection: 3,
  subsubsection: 4
}

export type OutlineHeading = {
  kind: 'heading'
  command: OutlineCommand
  /** 0 for \part down to 4 for \subsubsection. */
  level: number
  title: string
  /** Not numbered (`\section*`). */
  starred: boolean
  /** 1-based line of the command. */
  line: number
  /** Last line of the section, subsections included. */
  endLine: number
  /** Words in the section, subsections included. */
  words: number
}

export type OutlineInput = {
  kind: 'input'
  /** The name as written in `\input{…}`, without a forced extension. */
  target: string
  line: number
}

export type TexOutline = {
  items: (OutlineHeading | OutlineInput)[]
  /** Words of the text between \begin{document} and \end{document}, or of the whole file. */
  words: number
}

/** Replaces each unescaped `%` comment with spaces, so line and column numbers stay put. */
export function blankTexComments(source: string): string {
  return source.replace(
    /(^|[^\\])((?:\\\\)*)%[^\n]*/g,
    (match, before: string, slashes: string) => {
      const kept = before + slashes
      return kept + ' '.repeat(match.length - kept.length)
    }
  )
}

const SKIPPED_ENVIRONMENTS =
  /\\begin\{(equation\*?|align\*?|alignat\*?|eqnarray\*?|gather\*?|multline\*?|flalign\*?|displaymath|math|verbatim\*?|lstlisting|minted|tikzpicture|tabular\*?|tabularx|algorithmic|filecontents\*?)\}[\s\S]*?\\end\{\1\}/g

// Commands whose arguments are not prose: references, file names, sizes, options.
const NON_TEXT_COMMANDS =
  /\\(?:cite[a-zA-Z]*|ref|eqref|cref|Cref|autoref|pageref|nameref|label|includegraphics|usepackage|RequirePackage|input|include|bibliography|bibliographystyle|addbibresource|url|documentclass|newcommand|renewcommand|providecommand|DeclareMathOperator|setlength|addtolength|vspace\*?|hspace\*?|pagestyle|thispagestyle|bibitem|color|textcolor|definecolor|graphicspath|newtheorem|setcounter|captionsetup)\*?(?:\[[^\]]*\])*(?:\{[^{}]*\})*/g

/** The prose words of TeX text: math, commands, references and comments left out. */
export function countTexWords(source: string): number {
  let text = blankTexComments(source)
  const begin = text.indexOf('\\begin{document}')
  if (begin !== -1) {
    text = text.slice(begin + '\\begin{document}'.length)
  }
  const end = text.indexOf('\\end{document}')
  if (end !== -1) {
    text = text.slice(0, end)
  }
  text = text
    .replace(SKIPPED_ENVIRONMENTS, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\\\[[\s\S]*?\\\]/g, ' ')
    .replace(/\\\([\s\S]*?\\\)/g, ' ')
    .replace(/(^|[^\\])\$[^$]*\$/g, '$1 ')
    .replace(NON_TEXT_COMMANDS, ' ')
    .replace(/\\href\{[^{}]*\}/g, ' ')
    .replace(/\\[a-zA-Z@]+\*?/g, ' ')
    .replace(/\\./g, ' ')
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0
}

/** The text of a balanced `{…}` group starting at `from`, and where it ends; null when unbalanced. */
function readGroup(text: string, from: number): { body: string; end: number } | null {
  if (text[from] !== '{') {
    return null
  }
  let depth = 0
  for (let index = from; index < text.length; index += 1) {
    const char = text[index]
    if (char === '\\') {
      index += 1
    } else if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return { body: text.slice(from + 1, index), end: index + 1 }
      }
    }
  }
  return null
}

function headingTitle(raw: string): string {
  return raw
    .replace(/\\texorpdfstring\s*\{[^{}]*\}\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:label|footnote)\s*\{[^{}]*\}/g, '')
    .replace(/\\[a-zA-Z@]+\*?\s*/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function lineStarts(text: string): number[] {
  const starts = [0]
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\n') {
      starts.push(index + 1)
    }
  }
  return starts
}

function lineOf(starts: readonly number[], offset: number): number {
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const mid = (low + high + 1) >> 1
    if (starts[mid] <= offset) {
      low = mid
    } else {
      high = mid - 1
    }
  }
  return low + 1
}

const MARKERS =
  /\\(part|chapter|section|subsection|subsubsection)(\*?)(?![a-zA-Z])|\\(?:input|include)\s*\{([^{}\n]+)\}/g

/** Sections (with their line spans and word counts) and `\input` files of one .tex file. */
export function parseTexOutline(source: string): TexOutline {
  const text = blankTexComments(source)
  const lines = source.split('\n')
  const starts = lineStarts(text)
  const documentEnd = text.indexOf('\\end{document}')
  const lastLine = documentEnd !== -1 ? lineOf(starts, documentEnd) - 1 : lines.length
  const items: (OutlineHeading | OutlineInput)[] = []
  for (const match of text.matchAll(MARKERS)) {
    const offset = match.index ?? 0
    if (documentEnd !== -1 && offset > documentEnd) {
      break
    }
    if (match[3] !== undefined) {
      items.push({ kind: 'input', target: match[3].trim(), line: lineOf(starts, offset) })
      continue
    }
    const command = outlineCommand(match[1])
    if (!command) {
      continue
    }
    let cursor = offset + match[0].length
    // An optional short title `[…]` comes first; the real title is the braced group.
    const optional = /^\s*\[[^\]\n]*\]/.exec(text.slice(cursor, cursor + 200))
    if (optional) {
      cursor += optional[0].length
    }
    const group = readGroup(
      text,
      cursor + (/^\s*/.exec(text.slice(cursor, cursor + 20))?.[0].length ?? 0)
    )
    items.push({
      kind: 'heading',
      command,
      level: LEVELS[command],
      title: group ? headingTitle(group.body) : '',
      starred: match[2] === '*',
      line: lineOf(starts, offset),
      endLine: lastLine,
      words: 0
    })
  }
  const headings = items.filter((item): item is OutlineHeading => item.kind === 'heading')
  headings.forEach((heading, index) => {
    const next = headings.slice(index + 1).find((candidate) => candidate.level <= heading.level)
    heading.endLine = Math.max(heading.line, next ? next.line - 1 : lastLine)
    heading.words = countTexWords(lines.slice(heading.line - 1, heading.endLine).join('\n'))
  })
  return { items, words: countTexWords(source) }
}

/** The source of a section: its command line through the line before the next section of its level. */
export function sectionSource(
  source: string,
  heading: Pick<OutlineHeading, 'line' | 'endLine'>
): string {
  return source
    .split('\n')
    .slice(heading.line - 1, heading.endLine)
    .join('\n')
    .replace(/\s+$/, '')
}

/** The heading a line falls under: the last one starting at or before it. */
export function headingAtLine(
  items: readonly (OutlineHeading | OutlineInput)[],
  line: number
): OutlineHeading | null {
  let found: OutlineHeading | null = null
  for (const item of items) {
    if (item.kind === 'heading' && item.line <= line) {
      found = item
    }
  }
  return found
}

/** `sections/intro` as written in `\input`, to the project-relative `.tex` path beside the main file. */
export function inputTexPath(mainSourcePath: string, target: string): string {
  const folder = mainSourcePath.replaceAll('\\', '/').split('/').slice(0, -1)
  const parts = [...folder]
  for (const part of target.replaceAll('\\', '/').split('/')) {
    if (part === '..') {
      parts.pop()
    } else if (part && part !== '.') {
      parts.push(part)
    }
  }
  const path = parts.join('/')
  return /\.tex$/i.test(path) ? path : `${path}.tex`
}
