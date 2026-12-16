type BufferLine = { isWrapped: boolean; translateToString: (trimRight?: boolean) => string }
type OutputBuffer = {
  length: number
  getLine: (index: number) => BufferLine | undefined
}

/**
 * Everything the terminal holds, scrollback and screen, as plain text: a wrapped line is joined
 * back into one, trailing spaces and the empty rows under the cursor are dropped.
 */
export function terminalOutputText(terminal: { buffer: { active: OutputBuffer } }): string {
  const buffer = terminal.buffer.active
  const lines: string[] = []
  let current: string | null = null
  for (let index = 0; index < buffer.length; index += 1) {
    const line = buffer.getLine(index)
    if (!line) {
      continue
    }
    const text = line.translateToString(true)
    if (line.isWrapped && current !== null) {
      current += text
    } else {
      if (current !== null) {
        lines.push(current)
      }
      current = text
    }
  }
  if (current !== null) {
    lines.push(current)
  }
  while (lines.at(-1) === '') {
    lines.pop()
  }
  return lines.length > 0 ? `${lines.join('\n')}\n` : ''
}

/** A file name for a terminal's saved output: its name with only safe characters, then `.txt`. */
export function terminalOutputFileName(label: string): string {
  const stem = Array.from(label.trim(), (char) => (char.charCodeAt(0) < 32 ? ' ' : char))
    .join('')
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${stem || 'terminal'}-output.txt`
}

/** Text size steps for the terminal's own zoom (the same range the Code layout's panes use). */
export const TERMINAL_MIN_FONT_SIZE = 8
export const TERMINAL_MAX_FONT_SIZE = 32

export function steppedTerminalFontSize(
  current: number,
  direction: 'in' | 'out' | 'reset',
  base: number
): number {
  if (direction === 'reset') {
    return base
  }
  const next = direction === 'in' ? current + 1 : current - 1
  return Math.min(TERMINAL_MAX_FONT_SIZE, Math.max(TERMINAL_MIN_FONT_SIZE, next))
}
