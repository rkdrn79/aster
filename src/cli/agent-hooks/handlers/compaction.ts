import {
  isRecord,
  readString,
  type AgentHookContext,
  type AgentHookHandler,
  type HookInput
} from '../hook-types'
import { lastUserRequestFromTranscript } from './transcript-tail'

export const BRIEF_MAX_CHARS = 9000
const BRIEF_TIMEOUT_MS = 5000
const LAST_PROMPT_MAX_CHARS = 3000
const COMPACT_BRIEF_CHARS = 4000

/** `aster research state brief` (P1-E). A missing command or any failure means no brief. */
async function readBrief(
  input: HookInput,
  ctx: AgentHookContext,
  extra: string[] = []
): Promise<string | null> {
  const args = ['research', 'state', 'brief', '--max-chars', String(BRIEF_MAX_CHARS)]
  if (ctx.sessionId !== 'unknown') {
    args.push('--session', ctx.sessionId)
  }
  const result = await ctx.services.runAster([...args, ...extra], {
    cwd: readString(input.cwd),
    timeoutMs: BRIEF_TIMEOUT_MS
  })
  const text = result.stdout.trim()
  return result.code === 0 && text ? text : null
}

function clipMiddle(text: string, max: number): string {
  if (text.length <= max) {
    return text
  }
  const half = Math.floor((max - 30) / 2)
  return `${text.slice(0, half)}\n[… ${text.length - 2 * half} characters …]\n${text.slice(-half)}`
}

/** SessionStart compact/resume: the latest state brief goes back into the fresh context. */
export const briefInjectionHandler: AgentHookHandler = {
  id: 'brief-injection',
  family: 'compaction',
  events: ['SessionStart'],
  async run(input, ctx) {
    if (input.source !== 'compact' && input.source !== 'resume') {
      return undefined
    }
    const brief = await readBrief(input, ctx)
    if (!brief) {
      return undefined
    }
    const why =
      input.source === 'compact'
        ? 'The conversation was just summarized. This is the current research state from Aster; trust it over the summary where they differ.'
        : 'This session was resumed. This is the current research state from Aster; it may be newer than the conversation.'
    return { additionalContext: `${why}\n\n${clipMiddle(brief, BRIEF_MAX_CHARS)}` }
  }
}

/** UserPromptSubmit: remembers the request word for word, for the PreCompact instructions. */
export const promptJournalHandler: AgentHookHandler = {
  id: 'prompt-journal',
  family: 'compaction',
  events: ['UserPromptSubmit'],
  run(input, ctx) {
    const prompt = readString(input.prompt)?.trim()
    if (prompt) {
      ctx.session.lastPrompt = { text: prompt.slice(0, 20_000), at: ctx.now() }
    }
    return undefined
  }
}

// `slug` names an Experiment and `ref` a Run (`<experiment>/<run>`) in the state brief.
const ID_KEYS = /^(?:id|slug|ref|[a-z]+Id)$/

/** Every `id`/`slug`/`ref`/`…Id` string in the brief JSON (`state brief --json` carries it under `brief`). */
export function collectIds(value: unknown, into = new Set<string>(), depth = 0): Set<string> {
  if (depth > 6 || into.size >= 80) {
    return into
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectIds(entry, into, depth + 1)
    }
  } else if (isRecord(value)) {
    for (const [key, entry] of Object.entries(value)) {
      if (ID_KEYS.test(key) && typeof entry === 'string' && entry.length <= 120) {
        into.add(entry)
      } else {
        collectIds(entry, into, depth + 1)
      }
    }
  }
  return into
}

type BriefFacts = { path?: string; ids: string[]; markdown?: string }

async function briefFacts(input: HookInput, ctx: AgentHookContext): Promise<BriefFacts> {
  const text = await readBrief(input, ctx, ['--json'])
  if (!text) {
    return { ids: [] }
  }
  try {
    const json: unknown = JSON.parse(text)
    const record = isRecord(json) ? json : {}
    const path = readString(record.path) ?? readString(record.briefPath) ?? readString(record.file)
    const markdown = readString(record.markdown)
    return { path, ids: [...collectIds(record.brief ?? record.json ?? record)], markdown }
  } catch {
    return { ids: [], markdown: text }
  }
}

export function buildCompactInstructions(facts: BriefFacts, lastRequest: string | null): string {
  const lines = [
    'Aster summary rules (from the Aster hook runtime):',
    'Keep these verbatim:',
    '- every Experiment, Run, claim, job, watch and task ID with its current state, and every number already recorded in a claim;',
    `- where the research state brief lives: ${facts.path ?? '`aster research state brief` (Aster re-adds it right after this summary)'};`,
    '- the files being edited and what was decided for each;',
    "- the user's last request, word for word (below)."
  ]
  if (facts.ids.length) {
    lines.push(`IDs in the current state: ${facts.ids.join(', ')}`)
  }
  lines.push(
    'Drop: command and training logs, file bodies, diffs already applied, stack traces past the first error line, and any tool output that can be read again from disk. Name the path or command that reproduces each instead.'
  )
  if (lastRequest) {
    lines.push(
      "The user's last request:",
      '<<<',
      clipMiddle(lastRequest, LAST_PROMPT_MAX_CHARS),
      '>>>'
    )
  }
  if (facts.markdown) {
    lines.push(
      'Current state brief (keep its IDs):',
      clipMiddle(facts.markdown, COMPACT_BRIEF_CHARS)
    )
  }
  return lines.join('\n')
}

/** PreCompact: plain-text instructions that Claude adds to the summary prompt. */
export const compactInstructionsHandler: AgentHookHandler = {
  id: 'compact-instructions',
  family: 'compaction',
  events: ['PreCompact'],
  async run(input, ctx) {
    const transcript = readString(input.transcript_path)
    const lastRequest =
      ctx.session.lastPrompt?.text ??
      (transcript
        ? lastUserRequestFromTranscript(ctx.services.readTail(transcript, 512 * 1024))
        : null)
    const facts = await briefFacts(input, ctx)
    return { compactInstructions: buildCompactInstructions(facts, lastRequest) }
  }
}
