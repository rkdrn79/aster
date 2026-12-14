// Fixtures: strings printed by Claude Code and Codex (several are copied from this repo's own captured
// frames and tests), plus phrasings from Hermes Agent's wording tests (NousResearch/hermes-agent, MIT,
// (c) 2025 Nous Research) where a CLI would pass them through.
import { describe, expect, it } from 'vitest'
import {
  classifyModelRefusal,
  providerResetAt,
  refusalAction,
  type ModelRefusalInput,
  type ModelRefusalReason
} from './model-refusal-classifier'

const NOW = Date.parse('2026-12-14T12:00:00Z')

type Row = [label: string, input: ModelRefusalInput, reason: ModelRefusalReason]

const CLAUDE_ROWS: Row[] = [
  [
    'a retired model (repo fixture, assistant error field)',
    {
      provider: 'claude',
      claudeError: 'model_not_found',
      text: "There's an issue with the selected model (claude-retired-1). It may not exist or you may not have access to it."
    },
    'model_not_found'
  ],
  [
    'a missing model told only in text',
    {
      provider: 'claude',
      text: "There's an issue with the selected model (claude-bogus-9). It may not exist or you may not have access to it. Run /model to pick a different model."
    },
    'model_not_found'
  ],
  [
    'a plan that does not include the model',
    {
      provider: 'claude',
      text: 'Claude Opus 4 is not available with the Claude Pro plan. If you have updated your subscription plan recently, run /logout and /login for the plan to take effect.'
    },
    'model_entitlement'
  ],
  [
    'a 429 rate limit body',
    {
      provider: 'claude',
      claudeError: 'rate_limit',
      text: 'API Error: 429 {"type":"error","error":{"type":"rate_limit_error","message":"This request would exceed the rate limit for your organization of 30,000 input tokens per minute."},"request_id":"req_011CSabc"}'
    },
    'rate_limit'
  ],
  [
    'a rejected request (repo fixture)',
    { provider: 'claude', text: 'API Error: Request rejected (429)' },
    'rate_limit'
  ],
  [
    'an overloaded 529 body',
    {
      provider: 'claude',
      text: 'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"},"request_id":"req_011CSdef"}'
    },
    'overloaded'
  ],
  [
    'an overloaded 529 (repo fixture)',
    { provider: 'claude', text: 'API Error: 529 upstream overloaded' },
    'overloaded'
  ],
  [
    'a usage window with a clock reset (repo fixture)',
    { provider: 'claude', text: "You've hit your limit · resets 3pm" },
    'rate_limit'
  ],
  [
    'the five hour limit',
    { provider: 'claude', text: '5-hour limit reached ∙ resets 3pm' },
    'rate_limit'
  ],
  [
    'the older epoch form',
    { provider: 'claude', text: 'Claude AI usage limit reached|1797249600' },
    'rate_limit'
  ],
  [
    'extra usage ran out (billing, no reset)',
    {
      provider: 'claude',
      claudeError: 'billing_error',
      text: 'API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}'
    },
    'billing'
  ],
  [
    'a signed-out CLI',
    {
      provider: 'claude',
      claudeError: 'authentication_failed',
      text: 'Invalid API key · Please run /login'
    },
    'auth_permanent'
  ],
  [
    'an expired OAuth token',
    {
      provider: 'claude',
      text: 'API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"OAuth token has expired. Please obtain a new token or refresh your existing token."}}'
    },
    'auth_permanent'
  ],
  [
    'an organization without access to Claude',
    {
      provider: 'claude',
      text: 'Your organization does not have access to Claude. Please login again or contact your administrator.'
    },
    'auth_permanent'
  ],
  [
    'a prompt over the window',
    {
      provider: 'claude',
      text: 'API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"prompt is too long: 213461 tokens > 200000 maximum"}}'
    },
    'context_overflow'
  ],
  [
    'a bare prompt-too-long line',
    { provider: 'claude', text: 'Prompt is too long' },
    'context_overflow'
  ],
  [
    'a request over the byte limit',
    {
      provider: 'claude',
      text: 'API Error: 413 {"type":"error","error":{"type":"request_too_large","message":"Request exceeds the maximum allowed number of bytes."}}'
    },
    'payload_too_large'
  ],
  [
    'a usage policy refusal',
    {
      provider: 'claude',
      text: 'API Error: Claude Code is unable to respond to this request, which appears to violate our Usage Policy (https://www.anthropic.com/legal/aup). Please double press esc to edit your last message or start a new session for Claude Code to assist with a different task.'
    },
    'content_policy_blocked'
  ],
  [
    'a malformed request',
    {
      provider: 'claude',
      text: 'API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"messages.3.content.0.tool_result: tool_use_id not found"}}'
    },
    'format_error'
  ],
  [
    'an internal server error',
    {
      provider: 'claude',
      text: 'API Error: 500 {"type":"error","error":{"type":"api_error","message":"Internal server error"}}'
    },
    'server_error'
  ],
  [
    'a turn limit is not a rate limit',
    { provider: 'claude', text: 'turn limit reached' },
    'unknown'
  ]
]

const CODEX_ROWS: Row[] = [
  [
    'a model the ChatGPT account cannot use (repo fixture, nested JSON string)',
    {
      provider: 'codex',
      codexErrorInfo: 'other',
      text: '{"type":"error","status":400,"error":{"type":"invalid_request_error","message":"The \'gpt-qa-nonexistent\' model is not supported when using Codex with a ChatGPT account."}}'
    },
    'model_entitlement'
  ],
  [
    'the same, as Hermes words it',
    {
      provider: 'codex',
      text: "The 'gpt-5.5-codex' model is not supported when using Codex with a ChatGPT account."
    },
    'model_entitlement'
  ],
  [
    'an unknown model in the OpenAI words',
    {
      provider: 'codex',
      text: 'unexpected status 404 Not Found: {"error":{"message":"The model `gpt-9` does not exist or you do not have access to it.","type":"invalid_request_error","code":"model_not_found"}}'
    },
    'model_not_found'
  ],
  [
    'the usage limit with a duration',
    {
      provider: 'codex',
      codexErrorInfo: 'usageLimitExceeded',
      text: "You've hit your usage limit. Upgrade to Pro (https://openai.com/chatgpt/pricing) or try again in 4 days 5 hours 39 minutes."
    },
    'rate_limit'
  ],
  [
    'a weekly limit with a short reset (Hermes wording)',
    { provider: 'codex', text: 'Weekly usage limit reached. Resets in 6hr 29min.' },
    'rate_limit'
  ],
  [
    'retry exhaustion on 429',
    { provider: 'codex', text: 'exceeded retry limit, last status: 429 Too Many Requests' },
    'rate_limit'
  ],
  [
    'a server at capacity',
    {
      provider: 'codex',
      codexErrorInfo: 'serverOverloaded',
      text: 'Selected model is at capacity. Please try a different model.'
    },
    'overloaded'
  ],
  [
    'high demand',
    {
      provider: 'codex',
      text: "We're currently experiencing high demand, which may cause temporary errors."
    },
    'overloaded'
  ],
  [
    'a 429 whose body says overloaded is load, not quota (Hermes)',
    {
      provider: 'codex',
      status: 429,
      text: 'The service may be temporarily overloaded, please try again later'
    },
    'overloaded'
  ],
  [
    'a message-only overload (Hermes)',
    {
      provider: 'codex',
      text: 'Anthropic API error: Overloaded - the service is temporarily overloaded'
    },
    'overloaded'
  ],
  [
    'the context window',
    {
      provider: 'codex',
      codexErrorInfo: 'contextWindowExceeded',
      text: "Codex ran out of room in the model's context window. Start a new thread or clear earlier history before retrying."
    },
    'context_overflow'
  ],
  [
    'a 401',
    {
      provider: 'codex',
      codexErrorInfo: 'unauthorized',
      text: 'unexpected status 401 Unauthorized'
    },
    'auth_permanent'
  ],
  [
    'an account balance wall (Hermes)',
    {
      provider: 'codex',
      text: "Model 'anthropic/claude-opus-5' requires available credits. Your account balance is too low to use paid models."
    },
    'billing'
  ],
  [
    'a bare usage limit (repo fixture)',
    { provider: 'codex', text: 'usage limit reached' },
    'rate_limit'
  ]
]

describe('classifyModelRefusal', () => {
  it.each([...CLAUDE_ROWS, ...CODEX_ROWS])('%s', (_label, input, reason) => {
    expect(classifyModelRefusal({ ...input, now: NOW }).reason).toBe(reason)
  })

  it('advances on the refusals of the model and shows a notice for the rest', () => {
    for (const reason of [
      'model_not_found',
      'model_entitlement',
      'rate_limit',
      'upstream_rate_limit',
      'billing',
      'overloaded'
    ] as const) {
      expect(refusalAction(reason)).toBe('advance')
    }
    for (const reason of [
      'context_overflow',
      'payload_too_large',
      'content_policy_blocked',
      'format_error',
      'auth_permanent'
    ] as const) {
      expect(refusalAction(reason)).toBe('notice')
    }
    for (const reason of ['server_error', 'timeout', 'unknown'] as const) {
      expect(refusalAction(reason)).toBe('none')
    }
  })

  it('never moves to another model for a failure the model did not cause', () => {
    for (const [, input, reason] of [...CLAUDE_ROWS, ...CODEX_ROWS]) {
      const verdict = classifyModelRefusal({ ...input, now: NOW })
      if (verdict.action === 'advance') {
        expect([
          'model_not_found',
          'model_entitlement',
          'rate_limit',
          'billing',
          'overloaded'
        ]).toContain(reason)
      }
    }
  })

  it('reads the status from the structured body, a nested string, or the sentence', () => {
    expect(
      classifyModelRefusal({ provider: 'claude', text: CLAUDE_ROWS[3][1].text, now: NOW }).status
    ).toBe(429)
    expect(
      classifyModelRefusal({ provider: 'codex', text: CODEX_ROWS[0][1].text, now: NOW }).status
    ).toBe(400)
    expect(
      classifyModelRefusal({ provider: 'codex', text: CODEX_ROWS[5][1].text, now: NOW }).status
    ).toBe(429)
  })

  it('carries the reset time of a rate limit, and none for a refused model', () => {
    const limited = classifyModelRefusal({
      provider: 'codex',
      text: CODEX_ROWS[3][1].text,
      now: NOW
    })
    expect(limited.resetAtMs).toBe(NOW + ((4 * 24 + 5) * 60 + 39) * 60_000)
    const typed = classifyModelRefusal({
      provider: 'claude',
      claudeError: 'rate_limit',
      text: 'API Error: 429',
      resetAtMs: NOW + 90_000,
      now: NOW
    })
    expect(typed.resetAtMs).toBe(NOW + 90_000)
    expect(classifyModelRefusal({ ...CLAUDE_ROWS[0][1], now: NOW }).resetAtMs).toBeUndefined()
  })

  it('does not trust a bare claudeError over text that names another cause', () => {
    // A typed rate limit stays a rate limit; a typed sign-in failure is never advanced past.
    expect(
      classifyModelRefusal({
        provider: 'claude',
        claudeError: 'authentication_failed',
        text: 'overloaded',
        now: NOW
      }).action
    ).toBe('notice')
  })
})

describe('providerResetAt', () => {
  it('reads durations, seconds fields, retry-after, ISO instants and clock times', () => {
    expect(providerResetAt('Resets in 6hr 29min.', NOW)).toBe(NOW + (6 * 60 + 29) * 60_000)
    expect(providerResetAt('Usage limit reached, try again in 5 minutes', NOW)).toBe(
      NOW + 5 * 60_000
    )
    expect(providerResetAt("{'resets_in_seconds': 3600}", NOW)).toBe(NOW + 3_600_000)
    expect(providerResetAt('Rate limited. retry after 30 seconds', NOW)).toBe(NOW + 30_000)
    expect(providerResetAt('usage limit reached; resets at 2026-12-14T15:00:00Z', NOW)).toBe(
      Date.parse('2026-12-14T15:00:00Z')
    )
    expect(providerResetAt('You have hit your limit. It will reset at 3pm (UTC)', NOW)).toBe(
      Date.parse('2026-12-14T15:00:00Z')
    )
    expect(providerResetAt('resets 9am (America/New_York)', NOW)).toBe(
      Date.parse('2026-12-14T14:00:00Z')
    )
  })

  it('gives nothing for a wording without a time, a past instant, or a reset a month away', () => {
    expect(
      providerResetAt('quota exceeded, please retry after the window resets', NOW)
    ).toBeUndefined()
    expect(providerResetAt('resets at 2026-12-14T09:00:00Z', NOW)).toBeUndefined()
    expect(providerResetAt('resets in 90 days', NOW)).toBeUndefined()
  })
})
