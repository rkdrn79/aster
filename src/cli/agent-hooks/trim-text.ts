/** Tool results above this many characters are trimmed (~4 KB, the plan's threshold). */
export const TRIM_THRESHOLD_CHARS = 4096

const ERROR_LINE =
  /\b(error|errors|exception|traceback|fatal|failed|failure|panic|segmentation fault|killed|oom|out of memory|nan|assert(ion)?|denied|cannot|could not|undefined reference|exit code)\b/i
const MAX_ERROR_LINES = 20
const MAX_LINE_CHARS = 300

export type TrimBudget = {
  headChars: number
  tailChars: number
  headLines: number
  tailLines: number
}

export const DEFAULT_TRIM_BUDGET: TrimBudget = {
  headChars: 1400,
  tailChars: 1400,
  headLines: 40,
  tailLines: 40
}

export type TrimmedText = {
  totalLines: number
  /** 1-based inclusive line ranges kept at the start and end. */
  head: [number, number]
  tail: [number, number]
  errorLines: { line: number; text: string }[]
}

function clipLine(line: string): string {
  return line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line
}

/** How many lines fit the budget, counted from the start, or from the end when `fromEnd`. */
function takeLines(
  lines: readonly string[],
  available: number,
  maxLines: number,
  maxChars: number,
  fromEnd: boolean
): number {
  let chars = 0
  let count = 0
  while (count < available && count < maxLines) {
    const line = fromEnd ? lines[lines.length - 1 - count] : lines[count]
    const next = chars + line.length + 1
    if (next > maxChars && count > 0) {
      break
    }
    chars = next
    count++
  }
  return count
}

/** Head and tail lines plus the error-looking lines between them; null when nothing to trim. */
export function trimLines(
  text: string,
  budget: TrimBudget = DEFAULT_TRIM_BUDGET
): TrimmedText | null {
  const lines = text.split('\n')
  const headCount = takeLines(lines, lines.length, budget.headLines, budget.headChars, false)
  const tailCount = takeLines(
    lines,
    lines.length - headCount,
    budget.tailLines,
    budget.tailChars,
    true
  )
  const tailStart = lines.length - tailCount
  if (tailStart <= headCount) {
    return null
  }
  const errorLines: { line: number; text: string }[] = []
  const seen = new Set<string>()
  for (let index = headCount; index < tailStart; index++) {
    const line = lines[index]
    if (ERROR_LINE.test(line) && !seen.has(line.trim())) {
      seen.add(line.trim())
      errorLines.push({ line: index + 1, text: clipLine(line) })
    }
  }
  const keptErrors =
    errorLines.length > MAX_ERROR_LINES
      ? [...errorLines.slice(0, 5), ...errorLines.slice(-(MAX_ERROR_LINES - 5))]
      : errorLines
  return {
    totalLines: lines.length,
    head: [1, headCount],
    tail: [tailStart + 1, lines.length],
    errorLines: keptErrors
  }
}

function kilobytes(chars: number): string {
  return `${(chars / 1024).toFixed(1)} KB`
}

/** Command output: head, a marker naming the saved copy, error lines, tail. */
export function trimCommandOutput(
  text: string,
  savedPath: string | null,
  budget: TrimBudget = DEFAULT_TRIM_BUDGET
): string | null {
  const where = savedPath
    ? `full output saved to ${savedPath}; read the part you need from there`
    : 'run it again with less output for the rest'
  const trimmed = trimLines(text, budget)
  if (!trimmed) {
    // A few very long lines (minified JSON, progress bars): cut by characters instead.
    if (text.length <= budget.headChars + budget.tailChars + 200) {
      return null
    }
    return [
      text.slice(0, budget.headChars),
      `… [Aster trimmed ${kilobytes(text.length - budget.headChars - budget.tailChars)} of ${kilobytes(text.length)}; ${where}] …`,
      text.slice(-budget.tailChars)
    ].join('\n')
  }
  const omitted = trimmed.tail[0] - trimmed.head[1] - 1
  const lines = text.split('\n')
  const parts = [
    lines.slice(0, trimmed.head[1]).map(clipLine).join('\n'),
    `… [Aster trimmed ${omitted} of ${trimmed.totalLines} lines (${kilobytes(text.length)}); ${where}]`
  ]
  if (trimmed.errorLines.length) {
    parts.push(
      `[error lines from the trimmed part]\n${trimmed.errorLines.map((entry) => `${entry.line}: ${entry.text}`).join('\n')}`
    )
  }
  parts.push(`[last ${trimmed.tail[1] - trimmed.tail[0] + 1} lines]`)
  parts.push(
    lines
      .slice(trimmed.tail[0] - 1)
      .map(clipLine)
      .join('\n')
  )
  return parts.join('\n')
}
