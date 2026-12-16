import { translate } from '@/i18n/i18n'

const MAX_LOG_CHARS = 500_000

// Tectonic's notes, newest first wins: `note: downloading article.cls`, `note: Running TeX ...`.
const PHASES: readonly (readonly [RegExp, () => string])[] = [
  [
    /\b(downloading|connecting to|resolved to)\b/i,
    () =>
      translate('research.writing.build.phase.downloading', 'Downloading TeX packages (one-time)…')
  ],
  [
    /generating format/i,
    () => translate('research.writing.build.phase.format', 'Preparing the TeX format (one-time)…')
  ],
  [
    /\bRerunning TeX\b/i,
    () => translate('research.writing.build.phase.again', 'Typesetting again…')
  ],
  [
    /\bRunning (BibTeX|biber)\b/i,
    () => translate('research.writing.build.phase.bibliography', 'Building the bibliography…')
  ],
  [/\bRunning TeX\b/i, () => translate('research.writing.build.phase.typesetting', 'Typesetting…')],
  [
    /\bRunning xdvipdfmx\b/i,
    () => translate('research.writing.build.phase.pdf', 'Writing the PDF…')
  ]
]

const LOCATED = /^(error|warning): (.+?\.(?:tex|sty|cls|bib|bbl|ltx)):(\d+): (.+)$/i

export type CompileLogProblem = {
  severity: 'error' | 'warning'
  /** Project-relative TeX path, or null when the engine named a file outside the manuscript folder. */
  sourcePath: string | null
  file: string
  line: number
  message: string
}

/** Keeps the newest output when a runaway build prints more than the dialog should hold. */
export function appendCompileLog(log: string, text: string): string {
  const next = log + text
  return next.length > MAX_LOG_CHARS ? next.slice(-MAX_LOG_CHARS) : next
}

/** What the build is doing now, read from its latest progress note. */
export function compileStatusText(log: string): string {
  const lines = log.split(/\r?\n/)
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const phase = PHASES.find(([pattern]) => pattern.test(lines[index]))
    if (phase) {
      return phase[1]()
    }
  }
  return translate('research.writing.build.phase.starting', 'Starting Tectonic…')
}

/** A file the engine names relative to the main .tex folder, as a project-relative path. */
export function compileSourcePath(mainSourcePath: string, file: string): string | null {
  if (file.startsWith('/') || /^[A-Za-z]:/.test(file)) {
    return null
  }
  const parts = mainSourcePath.replaceAll('\\', '/').split('/').slice(0, -1)
  for (const part of file.replaceAll('\\', '/').split('/')) {
    if (part === '..') {
      if (!parts.length) {
        return null
      }
      parts.pop()
    } else if (part && part !== '.') {
      parts.push(part)
    }
  }
  return parts.join('/')
}

/** `error: sections/intro.tex:12: Undefined control sequence` lines, errors first. */
export function compileLogProblems(log: string, mainSourcePath: string): CompileLogProblem[] {
  const seen = new Set<string>()
  const problems: CompileLogProblem[] = []
  for (const line of log.split(/\r?\n/)) {
    const match = LOCATED.exec(line.trim())
    if (!match || seen.has(match[0])) {
      continue
    }
    seen.add(match[0])
    problems.push({
      severity: match[1].toLowerCase() === 'error' ? 'error' : 'warning',
      sourcePath: compileSourcePath(mainSourcePath, match[2]),
      file: match[2],
      line: Number(match[3]),
      message: match[4]
    })
  }
  return problems.sort(
    (first, second) => Number(first.severity !== 'error') - Number(second.severity !== 'error')
  )
}

const EXPLANATIONS: readonly (readonly [RegExp, (match: RegExpExecArray) => string])[] = [
  [
    /Undefined control sequence/i,
    () =>
      translate(
        'research.writing.build.explain.undefinedCommand',
        "A command isn't defined. Check its spelling, or load the package that provides it."
      )
  ],
  [
    /Missing \$ inserted/i,
    () =>
      translate(
        'research.writing.build.explain.mathMode',
        'A math symbol sits outside math mode. Wrap it in $…$.'
      )
  ],
  [
    /Environment (\S+) undefined/i,
    (match) =>
      translate(
        'research.writing.build.explain.environment',
        "The environment {{name}} isn't defined. Check its name, or load the package that provides it.",
        { name: match[1] }
      )
  ],
  [
    /File [`'‘]?([^'’`]+?)['’]? not found|can(?:'|no)t find file|I can't find file/i,
    (match) =>
      translate(
        'research.writing.build.explain.fileNotFound',
        "A file wasn't found{{name}}. Check its name and path.",
        { name: match[1] ? `: ${match[1]}` : '' }
      )
  ],
  [
    /Missing \} inserted|Extra \}|Too many \}'s|Missing \{ inserted/i,
    () =>
      translate(
        'research.writing.build.explain.braces',
        "The braces { } don't match. Look for a missing or extra one near this line."
      )
  ],
  [
    /Runaway argument|Paragraph ended before/i,
    () =>
      translate(
        'research.writing.build.explain.runaway',
        "A command's argument never closed. Look for a missing } before a blank line."
      )
  ],
  [
    /Misplaced alignment tab character &/i,
    () =>
      translate(
        'research.writing.build.explain.ampersand',
        'A & appears outside a table. Write \\& for a literal ampersand.'
      )
  ],
  [
    /Citation [`'‘]?([^'’`]+?)['’]? .*undefined/i,
    (match) =>
      translate(
        'research.writing.build.explain.citation',
        "The citation {{key}} isn't in your .bib file.",
        { key: match[1] }
      )
  ],
  [
    /Reference [`'‘]?([^'’`]+?)['’]? .*undefined/i,
    (match) =>
      translate(
        'research.writing.build.explain.reference',
        'A reference points to a label that does not exist: {{label}}.',
        { label: match[1] }
      )
  ],
  [
    /Overfull \\hbox/i,
    () =>
      translate(
        'research.writing.build.explain.overfull',
        'A line is too wide and sticks out into the margin.'
      )
  ],
  [
    /halted on potential infinite loop/i,
    () =>
      translate(
        'research.writing.build.explain.loop',
        'The build looped. Fix the first error above and compile again.'
      )
  ]
]

/** One plain sentence for a TeX engine message people meet often, or null when there is none. */
export function explainCompileMessage(message: string): string | null {
  for (const [pattern, explain] of EXPLANATIONS) {
    const match = pattern.exec(message)
    if (match) {
      return explain(match)
    }
  }
  return null
}

const FAILURES: readonly (readonly [RegExp, (match: RegExpExecArray) => string])[] = [
  [
    /^LaTeX compilation failed\./,
    () => translate('research.writing.build.failed', "The PDF couldn't be built.")
  ],
  [
    /^Install Tectonic/,
    () =>
      translate(
        'research.writing.build.noCompiler',
        'Aster builds PDFs with Tectonic, and it is not installed. Install it, then restart Aster.'
      )
  ],
  [
    /stopped after (\d+) seconds without output/,
    (match) =>
      translate(
        'research.writing.build.idle',
        'The build stopped after {{seconds}} seconds without any output.',
        { seconds: match[1] }
      )
  ],
  [
    /printed too much output/,
    () =>
      translate(
        'research.writing.build.tooMuch',
        'LaTeX printed far too much output, so the build was stopped. A loop in the source is the usual cause.'
      )
  ],
  [
    /missing or exceeds the 24 MiB/,
    () =>
      translate(
        'research.writing.build.pdfTooBig',
        'The PDF is missing or larger than the 24 MiB the preview can open.'
      )
  ],
  [
    /^Choose a main \.tex file/,
    () =>
      translate(
        'research.writing.build.noMain',
        'Choose the main .tex file for this project first.'
      )
  ],
  [
    /local workspace only/,
    () =>
      translate(
        'research.writing.build.localOnly',
        'PDFs are built on this Mac or on a server connected through Aster.'
      )
  ]
]

/** A build failure in plain words, with the first located error as a link target when there is one. */
export function describeBuildFailure(
  error: string,
  problems: readonly CompileLogProblem[]
): { text: string; problem: CompileLogProblem | null } {
  const known = FAILURES.find(([pattern]) => pattern.test(error))
  const first = problems.find((problem) => problem.severity === 'error') ?? null
  return { text: known ? known[1](known[0].exec(error)!) : error, problem: first }
}

/** How many of each kind the build reported, for a one-line summary after a build. */
export function compileProblemCounts(problems: readonly CompileLogProblem[]): {
  errors: number
  warnings: number
} {
  const errors = problems.filter((problem) => problem.severity === 'error').length
  return { errors, warnings: problems.length - errors }
}

/** The last lines of a build log, for a prompt: bounded so a runaway build cannot flood a chat. */
export function compileLogTail(log: string, maxLines = 60, maxChars = 6000): string {
  const lines = log.split(/\r?\n/).filter((line) => line.trim() !== '')
  const tail = lines.slice(-maxLines).join('\n')
  return tail.length > maxChars ? tail.slice(-maxChars) : tail
}
