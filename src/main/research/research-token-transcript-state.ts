import { emptyTokenBucket, type TokenBucket } from './research-token-bucket'
import { field, NO_STEP, stringField } from './research-token-steps'

/**
 * What the token ledger keeps of one Claude Code transcript between reads: plain JSON, persisted
 * with the file's byte cursor so the next read resumes at the next line.
 */

const PROMPT_CHARS = 80

export type Usage = [input: number, cacheRead: number, cacheWrite: number, output: number]

/** The newest call: Claude Code streams one message as several records with growing usage. */
export type OpenCall = {
  id: string
  hour: number
  step: number
  band: number
  sidechain: boolean
  usage: Usage
}

/** A tool call waiting for its result: its step, the file it reads, whether this file counts it. */
export type PendingTool = [step: number, path: string | null, counted: boolean]

export type TranscriptState = {
  sessionId: string | null
  subagent: boolean
  prompt: string | null
  firstAt: number | null
  lastAt: number | null
  /** Calls per model, own (non-subagent) calls only. */
  models: Record<string, number>
  /** Keyed by epoch hour. */
  hours: Record<string, TokenBucket>
  /** Read tool results per file path: [reads, characters]. */
  reads: Record<string, [number, number]>
  readChars: number
  pending: Record<string, PendingTool>
  /** The step before the next call, for the main thread and for inline subagent records. */
  lastStep: [main: number, sidechain: number]
  open: OpenCall | null
  recent: string[]
  lastCallAt: number | null
  /** Message IDs and compaction IDs this file counted; another file repeating them is a copy. */
  owned: string[]
}

/** Says whether this file may count a message or compaction another file may also hold. */
export type TranscriptClaim = (key: string) => boolean

export function createTranscriptState(options: {
  sessionId: string | null
  subagent: boolean
}): TranscriptState {
  return {
    sessionId: options.sessionId,
    subagent: options.subagent,
    prompt: null,
    firstAt: null,
    lastAt: null,
    models: {},
    hours: {},
    reads: {},
    readChars: 0,
    pending: {},
    lastStep: [NO_STEP, NO_STEP],
    open: null,
    recent: [],
    lastCallAt: null,
    owned: []
  }
}

export type TranscriptRecord = {
  type?: unknown
  subtype?: unknown
  uuid?: unknown
  sessionId?: unknown
  timestamp?: unknown
  isSidechain?: unknown
  isMeta?: unknown
  isCompactSummary?: unknown
  message?: { id?: unknown; model?: unknown; usage?: unknown; content?: unknown }
}

/** The fields the ledger reads from one parsed transcript line; null when it is not an object. */
export function transcriptRecord(value: unknown): TranscriptRecord | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const message = field(value, 'message')
  return {
    type: field(value, 'type'),
    subtype: field(value, 'subtype'),
    uuid: field(value, 'uuid'),
    sessionId: field(value, 'sessionId'),
    timestamp: field(value, 'timestamp'),
    isSidechain: field(value, 'isSidechain'),
    isMeta: field(value, 'isMeta'),
    isCompactSummary: field(value, 'isCompactSummary'),
    message:
      typeof message === 'object' && message !== null
        ? {
            id: field(message, 'id'),
            model: field(message, 'model'),
            usage: field(message, 'usage'),
            content: field(message, 'content')
          }
        : undefined
  }
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

export function bucketAt(state: TranscriptState, hour: number): TokenBucket {
  const key = String(hour)
  let bucket = state.hours[key]
  if (!bucket) {
    bucket = emptyTokenBucket()
    state.hours[key] = bucket
  }
  return bucket
}

export function readUsage(value: unknown): Usage | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  return [
    count(field(value, 'input_tokens')),
    count(field(value, 'cache_read_input_tokens')),
    count(field(value, 'cache_creation_input_tokens')),
    count(field(value, 'output_tokens'))
  ]
}

export function resultChars(content: unknown): number {
  if (typeof content === 'string') {
    return content.length
  }
  if (!Array.isArray(content)) {
    return 0
  }
  let chars = 0
  for (const part of content) {
    const text = stringField(part, 'text')
    chars += text?.length ?? 0
  }
  return chars
}

export function promptText(record: TranscriptRecord): string | null {
  const content = record.message?.content
  const text =
    typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? (content.map((part) => stringField(part, 'text')).find((value) => value !== null) ?? null)
        : null
  const trimmed = text?.replace(/\s+/g, ' ').trim() ?? ''
  // Why: slash-command echoes and the CLI's caveat notes are not what the person asked.
  if (!trimmed || trimmed.startsWith('<') || trimmed.startsWith('Caveat:')) {
    return null
  }
  return trimmed.length > PROMPT_CHARS ? `${trimmed.slice(0, PROMPT_CHARS - 1)}…` : trimmed
}
