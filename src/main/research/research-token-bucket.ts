import {
  RESEARCH_TOKEN_CONTEXT_BANDS,
  RESEARCH_TOKEN_STEP_KINDS
} from '../../shared/research/research-token-usage-api'

export const STEP_COUNT = RESEARCH_TOKEN_STEP_KINDS.length
export const BAND_COUNT = RESEARCH_TOKEN_CONTEXT_BANDS.length

/** One hour of one transcript. `steps` and `context` hold [calls, cacheRead] per kind and band. */
export type TokenBucket = {
  input: number
  cacheRead: number
  cacheWrite: number
  output: number
  calls: number
  subagentCalls: number
  subagentCacheRead: number
  compactions: number
  polls: number
  idleWrite: number
  maxContext: number
  steps: number[]
  context: number[]
}

export function emptyTokenBucket(): TokenBucket {
  return {
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    output: 0,
    calls: 0,
    subagentCalls: 0,
    subagentCacheRead: 0,
    compactions: 0,
    polls: 0,
    idleWrite: 0,
    maxContext: 0,
    steps: Array.from({ length: STEP_COUNT * 2 }, () => 0),
    context: Array.from({ length: BAND_COUNT * 2 }, () => 0)
  }
}

export function addTokenBucket(target: TokenBucket, source: TokenBucket): void {
  target.input += source.input
  target.cacheRead += source.cacheRead
  target.cacheWrite += source.cacheWrite
  target.output += source.output
  target.calls += source.calls
  target.subagentCalls += source.subagentCalls
  target.subagentCacheRead += source.subagentCacheRead
  target.compactions += source.compactions
  target.polls += source.polls
  target.idleWrite += source.idleWrite
  target.maxContext = Math.max(target.maxContext, source.maxContext)
  source.steps.forEach((value, index) => (target.steps[index] += value))
  source.context.forEach((value, index) => (target.context[index] += value))
}

/** RESEARCH_TOKEN_CONTEXT_BANDS index of a call's context size. */
export function contextBand(context: number): number {
  return context < 100_000 ? 0 : context < 300_000 ? 1 : context < 600_000 ? 2 : 3
}
