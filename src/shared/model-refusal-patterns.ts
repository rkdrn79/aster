// Source: wording tables after Hermes Agent's `agent/error_classifier.py` (NousResearch/hermes-agent,
// MIT, (c) 2025 Nous Research), rewritten for the text Claude Code and Codex print.
// See THIRD_PARTY_NOTICES.md. All lowercase substrings, or regular expressions where a substring
// would match too much.

export const has = (text: string, patterns: readonly string[]): boolean =>
  patterns.some((pattern) => text.includes(pattern))

export function hasRegex(text: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text))
}

// A model the account may not use. Codex's marker is Hermes' CODEX_ACCOUNT_MODEL_ENTITLEMENT_MARKER.
export const ENTITLEMENT = [
  'model is not supported when using codex with a chatgpt account',
  'is not supported for this account',
  'not available with the claude',
  'is not available on your plan',
  'is not available for your plan',
  'not available on the free tier',
  'requires a pro plan',
  'requires a max plan',
  'requires an upgraded plan',
  'model is not allowed',
  'is not allowed for this',
  'not authorized to use this model',
  'model_not_allowed'
]
export const ENTITLEMENT_REGEX = [
  /\b(?:do|does|did) not have access to (?:the |this |that )?model\b/u,
  /\bnot available (?:with|on|for) (?:the |your |a )?(?:claude )?(?:free|pro|max|team|enterprise)\b/u,
  /\bmodel\b[^.]{0,80}\b(?:not allowed|not permitted|restricted|is not enabled)\b/u
]

export const MODEL_NOT_FOUND = [
  'model_not_found',
  'model not found',
  'invalid model',
  'unknown model',
  'unsupported model',
  'no such model',
  'is not a valid model',
  'issue with the selected model'
]
export const MODEL_NOT_FOUND_REGEX = [
  /\bmodel\b[^.]{0,80}\b(?:does not exist|do not exist|not found|may not exist|no longer available|has been retired|is deprecated)\b/u,
  /\bthe model [`'"]?[\w.:/[\]-]+[`'"]? does not exist\b/u
]

export const OVERLOADED = [
  'overloaded',
  'at capacity',
  'over capacity',
  'high demand',
  'currently experiencing high',
  'temporarily unavailable',
  'service unavailable',
  'servers are busy'
]

export const RATE_LIMIT = [
  'rate limit',
  'rate_limit',
  'ratelimit',
  'too many requests',
  'too many concurrent',
  'throttl',
  'requests per minute',
  'tokens per minute',
  'requests per day',
  'resource_exhausted',
  'resource exhausted'
]

// A limit on a window of use: it lifts at a reset time, so it is a rate limit once a reset is known.
export const USAGE_WINDOW = [
  'usage limit',
  'hit your limit',
  'reached your limit',
  'limit will reset',
  'quota exceeded',
  'exceeded your current quota',
  'insufficient_quota'
]

export const USAGE_WINDOW_REGEX = [
  // "5-hour limit reached", "weekly limit reached", "session limit reached"; not "turn limit reached".
  /\b(?:hour|weekly|daily|monthly|usage|session|opus|sonnet|credit) limit (?:reached|exceeded)\b/u
]

export const BILLING = [
  'credit balance',
  'insufficient credits',
  'insufficient balance',
  'insufficient funds',
  'out of extra usage',
  'payment required',
  'billing',
  'balance is too low',
  'requires available credits',
  'credits exhausted',
  'billing_error'
]

export const CONTEXT_OVERFLOW = [
  'prompt is too long',
  'context length',
  'context window',
  'maximum context',
  'input is too long',
  'too many tokens',
  'exceeds the context',
  'ran out of room',
  'context_length_exceeded',
  'maximum number of tokens'
]

export const PAYLOAD_TOO_LARGE = [
  'request_too_large',
  'request entity too large',
  'payload too large',
  'request exceeds the maximum allowed number of bytes',
  'image exceeds'
]

export const CONTENT_POLICY = [
  'violate our usage policy',
  'violates our usage policies',
  'violates openai',
  'appears to violate',
  'content_filter',
  'flagged by',
  'safety filter',
  'usage policy'
]

export const AUTH = [
  'authentication_error',
  'authentication_failed',
  'invalid api key',
  'invalid x-api-key',
  'please run /login',
  'oauth token has expired',
  'oauth token has been revoked',
  'token expired',
  'token has been revoked',
  'does not have access to claude',
  'not logged in',
  'unauthorized',
  'invalid_api_key',
  'failed to extract accountid'
]

export const SERVER_ERROR = [
  'internal server error',
  'bad gateway',
  'gateway timeout',
  'api_error',
  'internal_server_error'
]
export const TIMEOUT = [
  'timed out',
  'timeout',
  'connection reset',
  'econnreset',
  'socket hang up',
  'fetch failed'
]
