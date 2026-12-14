import { dirname, join } from 'node:path'
import { splitAsterContext } from '../../../shared/aster-context-block'
import {
  isRecord,
  readString,
  type AgentHookContext,
  type AgentHookHandler,
  type HookInput
} from '../hook-types'
import { queryTerms } from '../skill-routing/lexical'

const RECALL_TIMEOUT_MS = 3000
/** A request this short names too little to match a memory record; no process is started for it. */
const MIN_REQUEST_TERMS = 3
const MAX_QUERY_CHARS = 600
const MAX_SURFACED = 2
const MAX_SHOWN_KEPT = 200
const MAX_PROJECT_DEPTH = 8
const MEMORY_SECTION = /^## Memory\n([\s\S]*?)(?=^## |(?![\s\S]))/m
const MEMORY_ID = /\bmem-[1-9]\d{0,8}\b/g
const MEMORY_FOLDERS = [
  ['.aster', 'memory', 'records'],
  ['research', 'memory', 'records']
]

/** The research project around `cwd`, when it has any approved memory: where `.aster/memory/records` is. */
function memoryRecordsFolder(input: HookInput, ctx: AgentHookContext): string | null {
  let directory = readString(input.cwd)
  for (let depth = 0; directory && depth < MAX_PROJECT_DEPTH; depth += 1) {
    for (const folder of MEMORY_FOLDERS) {
      const catalog = join(directory, folder[0], 'project.json')
      if (ctx.services.statFile(catalog)) {
        const records = join(directory, ...folder)
        return ctx.services.hasEntries(records) ? records : null
      }
    }
    const parent = dirname(directory)
    directory = parent === directory ? undefined : parent
  }
  return null
}

/** Memory IDs the state brief's Memory section already put into the context. */
export function memoryIdsInBrief(text: string | undefined): string[] {
  const section = text ? MEMORY_SECTION.exec(text)?.[1] : undefined
  return section ? [...new Set(section.match(MEMORY_ID) ?? [])] : []
}

function remember(ctx: AgentHookContext, ids: readonly string[]): void {
  ctx.session.memoryShown = [...new Set([...(ctx.session.memoryShown ?? []), ...ids])].slice(
    -MAX_SHOWN_KEPT
  )
}

type Surfaced = { id: string; type: string; summary: string }

function surfacedFrom(stdout: string): Surfaced[] {
  try {
    const parsed: unknown = JSON.parse(stdout)
    const items = isRecord(parsed) && Array.isArray(parsed.items) ? parsed.items : []
    return items.flatMap((item) => {
      const id = isRecord(item) ? readString(item.id) : undefined
      const summary = isRecord(item) ? readString(item.summary) : undefined
      const type = isRecord(item) ? readString(item.type) : undefined
      return id && summary && type ? [{ id, type, summary }] : []
    })
  } catch {
    return []
  }
}

/**
 * Reviewed project memory in the context without repeats. The state brief carries it at
 * SessionStart (compact, resume); this handler notes which records that put in, forgets them
 * when the context is cleared, and on a person's message adds a short line only for a record
 * the message matches closely and the session has not been shown.
 */
export const memoryRecallHandler: AgentHookHandler = {
  id: 'memory-recall',
  family: 'compaction',
  events: ['SessionStart', 'UserPromptSubmit'],
  async run(input, ctx) {
    if (ctx.event === 'SessionStart') {
      ctx.session.memoryShown = []
      if (input.source === 'compact' || input.source === 'resume') {
        remember(ctx, memoryIdsInBrief(ctx.pending.additionalContext))
      }
      return undefined
    }
    const prompt = readString(input.prompt) ?? ''
    const request = (splitAsterContext(prompt)?.request ?? prompt).trim().slice(0, MAX_QUERY_CHARS)
    if (queryTerms(request).size < MIN_REQUEST_TERMS || !memoryRecordsFolder(input, ctx)) {
      return undefined
    }
    const shown = ctx.session.memoryShown ?? []
    const result = await ctx.services.runAster(
      [
        'research',
        'memory',
        'recall',
        '--strong',
        `--limit=${MAX_SURFACED}`,
        `--query=${request}`,
        ...shown.slice(-MAX_SHOWN_KEPT).map((id) => `--exclude=${id}`),
        '--json'
      ],
      { cwd: readString(input.cwd), timeoutMs: RECALL_TIMEOUT_MS }
    )
    const fresh = (result.code === 0 ? surfacedFrom(result.stdout) : [])
      .filter((item) => !shown.includes(item.id))
      .slice(0, MAX_SURFACED)
    if (fresh.length === 0) {
      return undefined
    }
    remember(
      ctx,
      fresh.map((item) => item.id)
    )
    const lines = fresh.map((item) => `- ${item.type}: ${item.summary} (${item.id})`)
    return {
      additionalContext: `Reviewed project memory that matches this request:\n${lines.join('\n')}\nMore: aster research memory show --id <id>`
    }
  }
}
