import {
  isRecord,
  readString,
  type AgentHookContext,
  type AgentHookHandler,
  type HookInput
} from '../hook-types'
import { readTarget, toolFilePath, toolName, WRITE_TOOLS, type ReadTarget } from '../tool-targets'
import { outputWillBeTrimmed } from './output-trim'

function clockTime(at: number): string {
  const date = new Date(at)
  return [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}

export function unchangedNote(path: string, readAt: number): string {
  return `Aster: ${path} has not changed since you read it at ${clockTime(readAt)} (same size and modification time), so its content is already earlier in this conversation. If you need it again anyway, repeat the same read and it will go through.`
}

function unchanged(ctx: AgentHookContext, path: string): boolean {
  const record = ctx.scope.reads[path]
  const stat = ctx.services.statFile(path)
  return Boolean(record && stat && stat.mtimeMs === record.mtimeMs && stat.size === record.size)
}

/** PreToolUse: decide before the tool runs, since a Bash command may change the file itself. */
function beforeRead(input: HookInput, ctx: AgentHookContext, target: ReadTarget): void {
  const record = ctx.scope.reads[target.path]
  if (!record) {
    return
  }
  if (!unchanged(ctx, target.path)) {
    delete ctx.scope.reads[target.path]
    return
  }
  // The agent repeated a read after being told it was unchanged: it really needs the text.
  if (ctx.scope.rereadNotices[target.path] !== undefined) {
    delete ctx.scope.rereadNotices[target.path]
    return
  }
  // Claude itself answers a repeated whole-file Read with "file unchanged"; leave that to it.
  if (target.via === 'Read' && target.full && record.via === 'Read') {
    return
  }
  const toolUseId = readString(input.tool_use_id)
  if (toolUseId) {
    ctx.scope.pendingRereads[toolUseId] = { path: target.path, readAt: record.at }
  }
}

function replacedOutput(input: HookInput, note: string): unknown {
  const response = input.tool_response
  if (!isRecord(response)) {
    return undefined
  }
  if (toolName(input) === 'Bash') {
    return { ...response, stdout: note, stderr: '' }
  }
  if (response.type === 'text' && isRecord(response.file)) {
    return { ...response, file: { ...response.file, content: note, numLines: 1 } }
  }
  return undefined
}

function remember(input: HookInput, ctx: AgentHookContext, target: ReadTarget): void {
  const response = isRecord(input.tool_response) ? input.tool_response : null
  if (!target.full || !response || outputWillBeTrimmed(input, ctx)) {
    return
  }
  if (target.via === 'Read') {
    const file = isRecord(response.file) ? response.file : null
    const whole =
      response.type === 'file_unchanged' ||
      (response.type === 'text' &&
        file !== null &&
        file.startLine === 1 &&
        typeof file.numLines === 'number' &&
        typeof file.totalLines === 'number' &&
        file.numLines >= file.totalLines)
    if (!whole) {
      return
    }
  } else if (response.interrupted === true) {
    return
  }
  const stat = ctx.services.statFile(target.path)
  if (stat) {
    ctx.scope.reads[target.path] = { ...stat, at: ctx.now(), via: target.via }
  }
}

/**
 * Re-read guard. A whole-file read is remembered with its mtime and size; a later read of the same
 * unchanged file runs (no permission decision, so nothing is blocked) and PostToolUse swaps its
 * output for a short "unchanged since your read at …" note. Repeating the read gets the text, and
 * compaction or /clear forgets every read, so the agent is never cut off from content it lost.
 */
export const rereadGuardHandler: AgentHookHandler = {
  id: 'reread-guard',
  family: 'reread',
  events: ['SessionStart', 'PreToolUse', 'PostToolUse'],
  run(input, ctx) {
    if (ctx.event === 'SessionStart') {
      if (input.source === 'compact' || input.source === 'clear') {
        for (const scope of Object.values(ctx.session.scopes)) {
          scope.reads = {}
          scope.pendingRereads = {}
          scope.rereadNotices = {}
        }
      }
      return undefined
    }
    const target = readTarget(input)
    if (ctx.event === 'PreToolUse') {
      if (target) {
        beforeRead(input, ctx, target)
      }
      return undefined
    }
    if (WRITE_TOOLS.has(toolName(input))) {
      const path = toolFilePath(input)
      if (path) {
        delete ctx.scope.reads[path]
      }
      return undefined
    }
    const toolUseId = readString(input.tool_use_id)
    const pending = toolUseId ? ctx.scope.pendingRereads[toolUseId] : undefined
    if (toolUseId && pending) {
      delete ctx.scope.pendingRereads[toolUseId]
      const response = isRecord(input.tool_response) ? input.tool_response : null
      if (response?.type !== 'file_unchanged' && unchanged(ctx, pending.path)) {
        const updated = replacedOutput(input, unchangedNote(pending.path, pending.readAt))
        if (updated !== undefined) {
          ctx.scope.rereadNotices[pending.path] = ctx.now()
          return { updatedToolOutput: updated }
        }
      }
    }
    if (target) {
      remember(input, ctx, target)
    }
    return undefined
  }
}
