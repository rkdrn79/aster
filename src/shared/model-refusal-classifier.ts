// Source: the error classes follow Hermes Agent's `agent/error_classifier.py` FailoverReason
// (NousResearch/hermes-agent, MIT, (c) 2025 Nous Research); the wording tables are rewritten for the
// text Claude Code and Codex print, which differs from a raw API error. See THIRD_PARTY_NOTICES.md.
//
// A worker's turn failed. Is it the MODEL that was refused (so the next chain entry may work), or
// something else (the prompt, the sign-in, the network), where another model changes nothing?
// Pure: no clock except the `now` it is given, no files.

import {
  AUTH,
  BILLING,
  CONTENT_POLICY,
  CONTEXT_OVERFLOW,
  ENTITLEMENT,
  ENTITLEMENT_REGEX,
  MODEL_NOT_FOUND,
  MODEL_NOT_FOUND_REGEX,
  OVERLOADED,
  PAYLOAD_TOO_LARGE,
  RATE_LIMIT,
  SERVER_ERROR,
  TIMEOUT,
  USAGE_WINDOW,
  USAGE_WINDOW_REGEX,
  has,
  hasRegex
} from './model-refusal-patterns'
import { providerResetAt } from './model-refusal-reset'
import { isRecord } from './agent-status-child-work-value-guards'

export { providerResetAt }

export type ModelRefusalProvider = 'claude' | 'codex' | 'gemini'

/** Why a turn failed, in the words of Hermes' FailoverReason where one exists. */
export type ModelRefusalReason =
  | 'model_not_found'
  | 'model_entitlement'
  | 'rate_limit'
  | 'upstream_rate_limit'
  | 'billing'
  | 'overloaded'
  | 'context_overflow'
  | 'payload_too_large'
  | 'content_policy_blocked'
  | 'format_error'
  | 'auth_permanent'
  | 'server_error'
  | 'timeout'
  | 'unknown'

/** `advance`: restart on the next chain entry. `notice`: stop and tell the person why; another model
 *  would not help. `none`: not a refusal of the model (the provider retries, or it is not a failure). */
export type ModelRefusalAction = 'advance' | 'notice' | 'none'

const ADVANCE: ReadonlySet<ModelRefusalReason> = new Set([
  'model_not_found',
  'model_entitlement',
  'rate_limit',
  'upstream_rate_limit',
  'billing',
  'overloaded'
])
const NOTICE: ReadonlySet<ModelRefusalReason> = new Set([
  'context_overflow',
  'payload_too_large',
  'content_policy_blocked',
  'format_error',
  'auth_permanent'
])

export function refusalAction(reason: ModelRefusalReason): ModelRefusalAction {
  return ADVANCE.has(reason) ? 'advance' : NOTICE.has(reason) ? 'notice' : 'none'
}

export type ModelRefusalInput = {
  provider: ModelRefusalProvider
  /** Everything the provider said about the failure: the result text, the error row text, the frame head. */
  text?: string
  /** Claude's `assistant.error` field (`model_not_found`, `rate_limit`, `billing_error`, ...). */
  claudeError?: string
  /** Codex's `codexErrorInfo` (`usageLimitExceeded`, `serverOverloaded`, ...); a string or `{ kind: ... }`. */
  codexErrorInfo?: string
  /** HTTP status, when the host has one apart from the text. */
  status?: number
  /** A typed reset time (epoch ms) from a `usageLimitReached` fact. */
  resetAtMs?: number
  now?: number
}

export type ModelRefusal = {
  reason: ModelRefusalReason
  action: ModelRefusalAction
  /** HTTP status found in the structured fields or the text. */
  status?: number
  /** Epoch ms the provider says the limit lifts; the model should not be tried before it. */
  resetAtMs?: number
  /** Which rule decided, for the route log. Never provider text. */
  rule: string
}

type Parsed = { status?: number; type?: string; code?: string; message: string }

/** The first JSON object in a provider sentence (`API Error: 429 {...}`), read twice when it is a JSON string. */
function parseBody(text: string): Parsed {
  const parsed: Parsed = { message: text }
  const start = text.indexOf('{')
  if (start === -1) {
    return parsed
  }
  for (let end = text.lastIndexOf('}'); end > start; end = text.lastIndexOf('}', end - 1)) {
    try {
      const body: unknown = JSON.parse(text.slice(start, end + 1))
      return readBody(body, text)
    } catch {
      // Try a shorter slice: the sentence may carry trailing words after the object.
    }
  }
  return parsed
}

function readBody(body: unknown, fallback: string): Parsed {
  if (!isRecord(body)) {
    return { message: fallback }
  }
  const record = body
  const inner = isRecord(record.error) ? record.error : record
  const message = typeof inner.message === 'string' ? inner.message : fallback
  const nested = message.trimStart().startsWith('{') ? parseBody(message) : null
  return {
    status:
      typeof record.status === 'number'
        ? record.status
        : typeof inner.status === 'number'
          ? inner.status
          : nested?.status,
    type: typeof inner.type === 'string' ? inner.type : nested?.type,
    code: typeof inner.code === 'string' ? inner.code : nested?.code,
    message: nested?.message ?? message
  }
}

const STATUS_PATTERNS = [
  /\bapi error[:(]?\s*\(?(\d{3})\b/iu,
  /\b(?:status|http|error code)[:= ]\s*(\d{3})\b/iu,
  /\b(\d{3})\s+(?:too many requests|bad request|unauthorized|forbidden|not found|payload too large|service unavailable|bad gateway|internal server error)\b/iu,
  /\((\d{3})\)/u
]

function statusFrom(text: string, parsed: Parsed, given?: number): number | undefined {
  if (given) {
    return given
  }
  if (parsed.status) {
    return parsed.status
  }
  for (const pattern of STATUS_PATTERNS) {
    const found = pattern.exec(text)?.[1]
    if (found) {
      const status = Number(found)
      if (status >= 400 && status < 600) {
        return status
      }
    }
  }
  return undefined
}

// ---------------------------------------------------------------------------------------------

const CLAUDE_ERROR_REASON: Readonly<Record<string, ModelRefusalReason>> = {
  model_not_found: 'model_not_found',
  rate_limit: 'rate_limit',
  billing_error: 'billing',
  authentication_failed: 'auth_permanent',
  max_output_tokens: 'unknown'
}

const CODEX_INFO_REASON: Readonly<Record<string, ModelRefusalReason>> = {
  usagelimitexceeded: 'rate_limit',
  serveroverloaded: 'overloaded',
  contextwindowexceeded: 'context_overflow',
  unauthorized: 'auth_permanent',
  internalservererror: 'server_error',
  httpconnectionfailed: 'timeout',
  responsestreamconnectionfailed: 'timeout'
}

function decided(
  reason: ModelRefusalReason,
  rule: string,
  status: number | undefined,
  resetAtMs: number | undefined
): ModelRefusal {
  return {
    reason,
    action: refusalAction(reason),
    rule,
    ...(status ? { status } : {}),
    ...(resetAtMs ? { resetAtMs } : {})
  }
}

/**
 * The verdict for one failed turn. The order is the point: a model the account cannot use and a
 * model that does not exist are checked before sign-in and request-shape errors, and a busy
 * server before a rate limit, as in Hermes, so a 429 that says "overloaded" is the provider's
 * load, not this account's quota.
 */
export function classifyModelRefusal(input: ModelRefusalInput): ModelRefusal {
  const now = input.now ?? Date.now()
  const raw = input.text ?? ''
  const parsed = parseBody(raw)
  const text = `${raw}\n${parsed.message}\n${parsed.type ?? ''} ${parsed.code ?? ''}`.toLowerCase()
  const status = statusFrom(raw, parsed, input.status)
  const reset = input.resetAtMs ?? providerResetAt(`${raw}\n${parsed.message}`, now)

  // 1. The provider's own typed word, when it gave one.
  const typed = input.claudeError ? CLAUDE_ERROR_REASON[input.claudeError] : undefined
  if (typed === 'model_not_found' || typed === 'auth_permanent') {
    // A typed sign-in failure is never a model problem; a typed missing model always is.
    return decided(typed, `claude:${input.claudeError}`, status, undefined)
  }
  const info = (input.codexErrorInfo ?? '').replace(/[^a-z]/giu, '').toLowerCase()
  const codexTyped = info ? CODEX_INFO_REASON[info] : undefined

  // 2. The model itself: unusable on this account, or gone.
  if (has(text, ENTITLEMENT) || hasRegex(text, ENTITLEMENT_REGEX)) {
    return decided('model_entitlement', 'text:entitlement', status, undefined)
  }
  if (has(text, MODEL_NOT_FOUND) || hasRegex(text, MODEL_NOT_FOUND_REGEX)) {
    return decided('model_not_found', 'text:model_not_found', status, undefined)
  }

  // 3. Sign-in: another model does not fix it.
  if (codexTyped === 'auth_permanent' || has(text, AUTH) || status === 401 || status === 403) {
    return decided('auth_permanent', 'text:auth', status, undefined)
  }

  // 4. Limits and load. Overloaded first: a busy server is not this account's quota.
  if (codexTyped === 'overloaded' || status === 529 || status === 503 || has(text, OVERLOADED)) {
    return decided('overloaded', 'text:overloaded', status, reset)
  }
  const windowed = has(text, USAGE_WINDOW) || hasRegex(text, USAGE_WINDOW_REGEX)
  if (
    typed === 'rate_limit' ||
    codexTyped === 'rate_limit' ||
    status === 429 ||
    windowed ||
    has(text, RATE_LIMIT)
  ) {
    // A limit that names no reset and talks money is a billing limit; with a reset it is a rate limit.
    if (!reset && has(text, BILLING)) {
      return decided('billing', 'text:billing', status, undefined)
    }
    const upstream = text.includes('upstream') && !windowed
    return decided(
      upstream ? 'upstream_rate_limit' : 'rate_limit',
      windowed ? 'text:usage_window' : 'text:rate_limit',
      status,
      reset
    )
  }
  if (typed === 'billing' || status === 402 || has(text, BILLING)) {
    return decided('billing', 'text:billing', status, reset)
  }

  // 5. The request itself: no other model changes it.
  if (codexTyped === 'context_overflow' || has(text, CONTEXT_OVERFLOW)) {
    return decided('context_overflow', 'text:context_overflow', status, undefined)
  }
  if (status === 413 || has(text, PAYLOAD_TOO_LARGE)) {
    return decided('payload_too_large', 'text:payload_too_large', status, undefined)
  }
  if (has(text, CONTENT_POLICY)) {
    return decided('content_policy_blocked', 'text:content_policy', status, undefined)
  }
  if (
    status === 400 ||
    status === 422 ||
    status === 404 ||
    text.includes('invalid_request_error')
  ) {
    return decided('format_error', 'status:request', status, undefined)
  }

  // 6. Transport: the provider or the network, which the CLI retries itself.
  if (
    codexTyped === 'server_error' ||
    (status !== undefined && status >= 500) ||
    has(text, SERVER_ERROR)
  ) {
    return decided('server_error', 'text:server_error', status, undefined)
  }
  if (codexTyped === 'timeout' || has(text, TIMEOUT)) {
    return decided('timeout', 'text:timeout', status, undefined)
  }
  return decided('unknown', 'none', status, undefined)
}
