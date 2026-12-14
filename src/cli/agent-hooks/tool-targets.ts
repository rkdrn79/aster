import { isAbsolute, normalize, resolve } from 'node:path'
import { readRecord, readString, type HookInput } from './hook-types'

export const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
export const READ_TOOLS = new Set(['Read', 'NotebookRead', 'Grep', 'Glob'])

export function toolName(input: HookInput): string {
  return readString(input.tool_name) ?? ''
}

export function toolInput(input: HookInput): Record<string, unknown> {
  return readRecord(input.tool_input) ?? {}
}

export function bashCommand(input: HookInput): string | undefined {
  return toolName(input) === 'Bash' ? readString(toolInput(input).command) : undefined
}

export function absolutePath(path: string, cwd: string | undefined): string {
  return normalize(isAbsolute(path) || !cwd ? path : resolve(cwd, path))
}

/** The file a file tool targets: `file_path`, `notebook_path`, or a search tool's `path`. */
export function toolFilePath(input: HookInput): string | undefined {
  const args = toolInput(input)
  const path = readString(args.file_path) ?? readString(args.notebook_path) ?? readString(args.path)
  return path ? absolutePath(path, readString(input.cwd)) : undefined
}

/**
 * The text a write puts into a file, for content rules. On a Stop event it is the agent's last
 * reply, so a rule can read what the agent is about to tell the person.
 */
export function writtenContent(input: HookInput): string {
  if (toolName(input) === 'Stop') {
    return readString(input.last_assistant_message) ?? ''
  }
  const args = toolInput(input)
  const edits = Array.isArray(args.edits)
    ? args.edits.map((edit) => readString(readRecord(edit)?.new_string) ?? '').join('\n')
    : ''
  return [readString(args.content), readString(args.new_string), readString(args.new_source), edits]
    .filter(Boolean)
    .join('\n')
}

export type ReadTarget = { path: string; full: boolean; via: 'Read' | 'Bash' }

const SHELL_META = /[|;&<>$`(){}*?[\]\n\\]/

export function shellWords(command: string): string[] | null {
  const words: string[] = []
  for (const match of command.trim().matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) {
    words.push(match[1] ?? match[2] ?? match[3] ?? '')
  }
  return words.length ? words : null
}

/** One file shown by `cat`, `head`, `tail` or `sed -n`; anything piped or compound is not a read. */
export function bashReadTarget(command: string, cwd: string | undefined): ReadTarget | null {
  const unquoted = command.replace(/"[^"]*"|'[^']*'/g, '')
  if (SHELL_META.test(unquoted)) {
    return null
  }
  const words = shellWords(command)
  if (!words) {
    return null
  }
  const [program, ...args] = words
  if (program === 'cat') {
    const files = args.filter((arg) => !arg.startsWith('-'))
    return files.length === 1 && args.every((arg) => arg === files[0] || arg === '-n')
      ? { path: absolutePath(files[0], cwd), full: true, via: 'Bash' }
      : null
  }
  if (program === 'head' || program === 'tail') {
    if (args.some((arg) => /^-[a-zA-Z]*[fF]/.test(arg) || arg.startsWith('--follow'))) {
      return null
    }
    const operands = args.filter(
      (arg, index) =>
        !arg.startsWith('-') && !(/^\d+$/.test(arg) && /^-[nc]$/.test(args[index - 1] ?? ''))
    )
    return operands.length === 1
      ? { path: absolutePath(operands[0], cwd), full: false, via: 'Bash' }
      : null
  }
  if (program === 'sed' && args[0] === '-n' && args.length === 3 && /^\d+(,\d+)?p$/.test(args[1])) {
    return { path: absolutePath(args[2], cwd), full: false, via: 'Bash' }
  }
  return null
}

const TEXT_READ_SKIP = /\.(png|jpe?g|gif|webp|bmp|ico|pdf|ipynb)$/i

/** What a Read or simple Bash read shows, and whether it is the whole file. */
export function readTarget(input: HookInput): ReadTarget | null {
  const name = toolName(input)
  const cwd = readString(input.cwd)
  if (name === 'Read') {
    const args = toolInput(input)
    const path = readString(args.file_path)
    if (!path || TEXT_READ_SKIP.test(path)) {
      return null
    }
    const full = args.offset === undefined && args.limit === undefined && args.pages === undefined
    return { path: absolutePath(path, cwd), full, via: 'Read' }
  }
  const command = bashCommand(input)
  return command ? bashReadTarget(command, cwd) : null
}
