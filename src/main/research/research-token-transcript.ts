import {
  RESEARCH_TOKEN_STEP_KINDS,
  type ResearchTokenStepKind
} from '../../shared/research/research-token-usage-api'
import { contextBand, type TokenBucket } from './research-token-bucket'
import {
  bucketAt,
  promptText,
  readUsage,
  resultChars,
  type OpenCall,
  type TranscriptClaim,
  type TranscriptRecord,
  transcriptRecord,
  type TranscriptState,
  type Usage
} from './research-token-transcript-state'
import {
  classifyToolUse,
  field,
  NO_STEP,
  stepIndex,
  strongerStep,
  stringField
} from './research-token-steps'

/**
 * Incremental reader of one Claude Code transcript (a session's `<id>.jsonl` or one of its subagent
 * files). Everything it needs to resume at the next line is in `TranscriptState`, which is plain JSON
 * so the scanner can persist it with the file's byte cursor.
 */

const HOUR_MS = 3_600_000
/** The prompt cache expires after 5 minutes without a call. */
const CACHE_IDLE_MS = 5 * 60_000
const MAX_PENDING_TOOLS = 256
const MAX_RECENT_IDS = 16
const MAX_READ_PATHS = 400

function rememberRecent(state: TranscriptState, id: string): void {
  state.recent.push(id)
  if (state.recent.length > MAX_RECENT_IDS) {
    state.recent.shift()
  }
}

function noteStep(state: TranscriptState, sidechain: boolean, kind: ResearchTokenStepKind): void {
  const slot = sidechain && !state.subagent ? 1 : 0
  state.lastStep[slot] = strongerStep(state.lastStep[slot], kind)
}

function addUsage(bucket: TokenBucket, call: OpenCall, delta: Usage): void {
  const [input, cacheRead, cacheWrite, output] = delta
  bucket.input += input
  bucket.cacheRead += cacheRead
  bucket.cacheWrite += cacheWrite
  bucket.output += output
  bucket.steps[call.step * 2 + 1] += cacheRead
  bucket.context[call.band * 2 + 1] += cacheRead
  if (call.sidechain) {
    bucket.subagentCacheRead += cacheRead
  }
  bucket.maxContext = Math.max(bucket.maxContext, call.usage[0] + call.usage[1] + call.usage[2])
}

function consumeCall(
  state: TranscriptState,
  record: TranscriptRecord,
  at: number,
  sidechain: boolean,
  claim: TranscriptClaim
): boolean {
  const message = record.message
  const id = typeof message?.id === 'string' ? message.id : null
  const usage = readUsage(message?.usage)
  const model = typeof message?.model === 'string' ? message.model : null
  if (!id || !usage || model === '<synthetic>') {
    return true
  }
  const open = state.open
  if (open?.id === id) {
    // A later record of the same streamed message: count only what grew.
    const [input, cacheRead, cacheWrite, output] = open.usage
    const delta: Usage = [
      Math.max(0, usage[0] - input),
      Math.max(0, usage[1] - cacheRead),
      Math.max(0, usage[2] - cacheWrite),
      Math.max(0, usage[3] - output)
    ]
    open.usage = [input + delta[0], cacheRead + delta[1], cacheWrite + delta[2], output + delta[3]]
    addUsage(bucketAt(state, open.hour), open, delta)
    return true
  }
  if (state.recent.includes(id)) {
    return false
  }
  rememberRecent(state, id)
  const slot = sidechain && !state.subagent ? 1 : 0
  const step = state.lastStep[slot] === NO_STEP ? stepIndex('other') : state.lastStep[slot]
  // Why before the claim: a copied call still answered the step before it.
  state.lastStep[slot] = NO_STEP
  if (!claim(id)) {
    return false
  }
  const hour = Math.floor(at / HOUR_MS)
  const call: OpenCall = {
    id,
    hour,
    step,
    band: contextBand(usage[0] + usage[1] + usage[2]),
    sidechain,
    usage
  }
  state.open = call
  const bucket = bucketAt(state, hour)
  bucket.calls += 1
  bucket.steps[step * 2] += 1
  bucket.context[call.band * 2] += 1
  if (sidechain) {
    bucket.subagentCalls += 1
  } else if (model) {
    state.models[model] = (state.models[model] ?? 0) + 1
  }
  if (state.lastCallAt !== null && at - state.lastCallAt > CACHE_IDLE_MS) {
    bucket.idleWrite += usage[2]
  }
  addUsage(bucket, call, usage)
  return true
}

function prunePending(state: TranscriptState): void {
  const ids = Object.keys(state.pending)
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_PENDING_TOOLS))) {
    delete state.pending[id]
  }
}

function consumeAssistant(
  state: TranscriptState,
  record: TranscriptRecord,
  at: number,
  sidechain: boolean,
  claim: TranscriptClaim
): void {
  const counted = consumeCall(state, record, at, sidechain, claim)
  const content = record.message?.content
  if (!Array.isArray(content)) {
    return
  }
  for (const part of content) {
    if (stringField(part, 'type') !== 'tool_use') {
      continue
    }
    const id = stringField(part, 'id')
    if (!id) {
      continue
    }
    const name = stringField(part, 'name') ?? ''
    const input = field(part, 'input')
    const kind = classifyToolUse(name, input)
    const path =
      kind === 'file-read' && (name === 'Read' || name === 'NotebookRead')
        ? (stringField(input, 'file_path') ?? stringField(input, 'notebook_path'))
        : null
    state.pending[id] = [stepIndex(kind), path, counted]
    if (kind === 'job-wait' && counted) {
      bucketAt(state, Math.floor(at / HOUR_MS)).polls += 1
    }
  }
  prunePending(state)
}

function noteRead(state: TranscriptState, path: string, chars: number): void {
  state.readChars += chars
  const entry = state.reads[path]
  if (entry) {
    entry[0] += 1
    entry[1] += chars
  } else if (Object.keys(state.reads).length < MAX_READ_PATHS) {
    state.reads[path] = [1, chars]
  }
}

function consumeUser(state: TranscriptState, record: TranscriptRecord, sidechain: boolean): void {
  if (record.isCompactSummary === true || record.isMeta === true) {
    return
  }
  const content = record.message?.content
  if (state.prompt === null && !state.subagent && !sidechain) {
    state.prompt = promptText(record)
  }
  if (typeof content === 'string') {
    noteStep(state, sidechain, 'user-message')
    return
  }
  if (!Array.isArray(content)) {
    return
  }
  for (const part of content) {
    const type = stringField(part, 'type')
    if (type === 'tool_result') {
      const id = stringField(part, 'tool_use_id') ?? ''
      const pending = state.pending[id]
      delete state.pending[id]
      noteStep(state, sidechain, pending ? RESEARCH_TOKEN_STEP_KINDS[pending[0]] : 'other')
      if (pending?.[1] && pending[2]) {
        noteRead(state, pending[1], resultChars(field(part, 'content')))
      }
    } else if (type === 'text' || type === 'image') {
      noteStep(state, sidechain, 'user-message')
    }
  }
}

/**
 * Cheap gate before JSON.parse: only these records matter, and a JSON serializer never escapes the
 * letters of a top-level `"type":"…"`, so a line without one of them cannot be one of them.
 */
function mayMatter(line: string): boolean {
  return (
    line.includes('"type":"assistant"') ||
    line.includes('"type":"user"') ||
    line.includes('compact_boundary')
  )
}

export function consumeTranscriptLine(
  state: TranscriptState,
  line: string,
  claim: TranscriptClaim
): void {
  if (!mayMatter(line)) {
    return
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return
  }
  const record = transcriptRecord(parsed)
  if (!record) {
    return
  }
  const parsedAt = typeof record.timestamp === 'string' ? Date.parse(record.timestamp) : Number.NaN
  const at = Number.isFinite(parsedAt) ? parsedAt : (state.lastAt ?? 0)
  if (state.sessionId === null && typeof record.sessionId === 'string') {
    state.sessionId = record.sessionId
  }
  const sidechain = state.subagent || record.isSidechain === true
  if (record.type === 'system' && record.subtype === 'compact_boundary') {
    const uuid = typeof record.uuid === 'string' ? record.uuid : null
    if (!uuid || claim(`compact:${uuid}`)) {
      bucketAt(state, Math.floor(at / HOUR_MS)).compactions += 1
    }
    state.lastStep[sidechain && !state.subagent ? 1 : 0] = NO_STEP
    return
  }
  if (record.type === 'assistant') {
    consumeAssistant(state, record, at, sidechain, claim)
  } else if (record.type === 'user') {
    consumeUser(state, record, sidechain)
  } else {
    return
  }
  if (Number.isFinite(parsedAt)) {
    state.firstAt = state.firstAt === null ? parsedAt : Math.min(state.firstAt, parsedAt)
    state.lastAt = state.lastAt === null ? parsedAt : Math.max(state.lastAt, parsedAt)
    // Why calls only: each call refreshes the prompt cache; a long tool run lets it expire.
    if (record.type === 'assistant') {
      state.lastCallAt = parsedAt
    }
  }
}
