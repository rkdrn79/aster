import { join } from 'node:path'
import {
  isRecord,
  readString,
  type AgentHookContext,
  type AgentHookHandler,
  type HookInput
} from '../hook-types'
import { bashCommand, toolInput, toolName } from '../tool-targets'
import { TRIM_THRESHOLD_CHARS, trimCommandOutput, trimLines, type TrimBudget } from '../trim-text'

/** One command through untrimmed, e.g. when the whole output is the point. */
export const FULL_OUTPUT_ESCAPE = '# aster: full-output'
/** Skill guides are meant to be read whole. */
const UNTRIMMED_COMMANDS = /\b(?:aster|orca)(?:-dev)?\s+skills\s+get\b/
const LOG_LIKE_PATH =
  /\.(?:log|out|err|jsonl|csv|tsv)$|(?:^|\/)(?:logs?|outputs?)\/|(?:^|\/)slurm-[^/]*$/i

const STDERR_BUDGET: TrimBudget = { headChars: 500, tailChars: 700, headLines: 12, tailLines: 20 }

function savedOutputPath(ctx: AgentHookContext, input: HookInput): string | null {
  if (!ctx.sessionDir) {
    return null
  }
  const id = (readString(input.tool_use_id) ?? String(ctx.now())).replace(/[^A-Za-z0-9_-]/g, '_')
  return join(ctx.sessionDir, 'outputs', `${id}.txt`)
}

function trimBash(input: HookInput, ctx: AgentHookContext): unknown {
  const response = input.tool_response
  const command = bashCommand(input) ?? ''
  if (
    !isRecord(response) ||
    command.includes(FULL_OUTPUT_ESCAPE) ||
    UNTRIMMED_COMMANDS.test(command)
  ) {
    return undefined
  }
  const stdout = readString(response.stdout) ?? ''
  const stderr = readString(response.stderr) ?? ''
  if (stdout.length + stderr.length <= TRIM_THRESHOLD_CHARS || response.isImage === true) {
    return undefined
  }
  let saved = savedOutputPath(ctx, input)
  if (
    saved &&
    !ctx.services.writeFile(
      saved,
      `$ ${command}\n\n--- stdout ---\n${stdout}\n--- stderr ---\n${stderr}\n`
    )
  ) {
    saved = null
  }
  const nextStdout =
    stdout.length > TRIM_THRESHOLD_CHARS / 2 ? trimCommandOutput(stdout, saved) : null
  const nextStderr = stderr.length > 1200 ? trimCommandOutput(stderr, saved, STDERR_BUDGET) : null
  if (nextStdout === null && nextStderr === null) {
    return undefined
  }
  return {
    ...response,
    ...(nextStdout !== null ? { stdout: nextStdout } : {}),
    ...(nextStderr !== null ? { stderr: nextStderr } : {})
  }
}

/** A Read the agent did not narrow itself, of a log-like file over the threshold. */
export function isTrimmableRead(input: HookInput): boolean {
  const args = toolInput(input)
  const response = isRecord(input.tool_response) ? input.tool_response : null
  const file = response && isRecord(response.file) ? response.file : null
  const path = readString(args.file_path) ?? ''
  return Boolean(
    toolName(input) === 'Read' &&
    args.offset === undefined &&
    args.limit === undefined &&
    response?.type === 'text' &&
    file &&
    (readString(file.content) ?? '').length > TRIM_THRESHOLD_CHARS &&
    LOG_LIKE_PATH.test(path.replaceAll('\\', '/'))
  )
}

function trimRead(input: HookInput): unknown {
  if (
    !isTrimmableRead(input) ||
    !isRecord(input.tool_response) ||
    !isRecord(input.tool_response.file)
  ) {
    return undefined
  }
  const response = input.tool_response
  const file = input.tool_response.file
  const content = readString(file.content) ?? ''
  const trimmed = trimLines(content)
  if (!trimmed) {
    return undefined
  }
  const lines = content.split('\n')
  const [, headEnd] = trimmed.head
  const [tailStart, tailEnd] = trimmed.tail
  // Why labels in the text: Claude numbers the returned lines itself, so after the cut its numbers
  // stop matching the file; these say which file lines each part really is.
  const parts = [
    `[Aster trimmed this log read: ${trimmed.totalLines} lines (${(content.length / 1024).toFixed(1)} KB). It is unchanged on disk at ${readString(file.filePath) ?? ''}; Read it with offset and limit for the part you need.]`,
    `[file lines 1-${headEnd}]`,
    lines.slice(0, headEnd).join('\n')
  ]
  if (trimmed.errorLines.length) {
    parts.push(
      `[error lines from file lines ${headEnd + 1}-${tailStart - 1}]`,
      trimmed.errorLines.map((entry) => `${entry.line}: ${entry.text}`).join('\n')
    )
  }
  parts.push(`[file lines ${tailStart}-${tailEnd}]`, lines.slice(tailStart - 1).join('\n'))
  const nextContent = parts.join('\n')
  return {
    ...response,
    file: { ...file, content: nextContent, numLines: nextContent.split('\n').length }
  }
}

function trimGrep(input: HookInput, ctx: AgentHookContext): unknown {
  const response = input.tool_response
  if (toolName(input) !== 'Grep' || !isRecord(response)) {
    return undefined
  }
  const content = readString(response.content) ?? ''
  if (content.length <= TRIM_THRESHOLD_CHARS) {
    return undefined
  }
  let saved = savedOutputPath(ctx, input)
  if (saved && !ctx.services.writeFile(saved, content)) {
    saved = null
  }
  const next = trimCommandOutput(content, saved)
  return next === null ? undefined : { ...response, content: next }
}

/**
 * PostToolUse: results over ~4 KB keep their head, tail and error lines plus where the whole
 * output went. Each rewrite keeps the tool's own output shape, which Claude checks before using it.
 */
export const outputTrimHandler: AgentHookHandler = {
  id: 'output-trim',
  family: 'trim',
  events: ['PostToolUse'],
  run(input, ctx) {
    if (ctx.pending.updatedToolOutput !== undefined) {
      return undefined
    }
    const name = toolName(input)
    const updated =
      name === 'Bash'
        ? trimBash(input, ctx)
        : name === 'Read'
          ? trimRead(input)
          : trimGrep(input, ctx)
    return updated === undefined ? undefined : { updatedToolOutput: updated }
  }
}

/** Whether this handler will cut the output, so the re-read guard does not count it as seen. */
export function outputWillBeTrimmed(input: HookInput, ctx: AgentHookContext): boolean {
  if (!ctx.families.has('trim')) {
    return false
  }
  const name = toolName(input)
  if (name === 'Read') {
    return isTrimmableRead(input)
  }
  const response = isRecord(input.tool_response) ? input.tool_response : null
  if (name !== 'Bash' || !response) {
    return false
  }
  const command = bashCommand(input) ?? ''
  const size =
    (readString(response.stdout) ?? '').length + (readString(response.stderr) ?? '').length
  return (
    size > TRIM_THRESHOLD_CHARS &&
    !command.includes(FULL_OUTPUT_ESCAPE) &&
    !UNTRIMMED_COMMANDS.test(command)
  )
}
