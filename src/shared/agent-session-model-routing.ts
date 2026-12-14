// A chat Aster started as a worker keeps the model chain it was routed on, so the host can move it
// to the next entry when the provider refuses the model (plan 4.6-3). The chain is a snapshot taken
// at launch: later edits to Settings or the project file do not reroute a worker already running.

import {
  MAX_CHAIN_ENTRIES,
  MODEL_WORK_CATEGORIES
} from '../research-harness/research-model-chains.mjs'
import { isRecord } from './agent-status-child-work-value-guards'

export type AgentSessionModelRoutingEntry = { model: string; effort?: string }

export type AgentSessionModelRouting = {
  category: string
  /** The agent the chain is for: `claude` or `codex`. */
  provider: 'claude' | 'codex'
  chain: AgentSessionModelRoutingEntry[]
  /** The chain entry the chat is on now. */
  index: number
  /** The last failed turn the host acted on, so one failure moves the chain once. */
  handledTurnId?: string
  /** The chain ran out, or a refusal no model fixes ended the walk; the host shows its notice once. */
  stoppedAt?: number
}

const MAX_TEXT = 128

function boundedText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_TEXT
}

function isChainEntry(entry: unknown): boolean {
  return (
    isRecord(entry) &&
    boundedText(entry.model) &&
    (entry.effort === undefined || boundedText(entry.effort))
  )
}

export function isAgentSessionModelRouting(value: unknown): value is AgentSessionModelRouting {
  if (!isRecord(value)) {
    return false
  }
  const { category, provider, chain, index, handledTurnId, stoppedAt } = value
  return (
    typeof category === 'string' &&
    MODEL_WORK_CATEGORIES.some((known) => known === category) &&
    (provider === 'claude' || provider === 'codex') &&
    Array.isArray(chain) &&
    chain.length > 0 &&
    chain.length <= MAX_CHAIN_ENTRIES &&
    chain.every(isChainEntry) &&
    typeof index === 'number' &&
    Number.isSafeInteger(index) &&
    index >= 0 &&
    index < chain.length &&
    (handledTurnId === undefined || boundedText(handledTurnId)) &&
    (stoppedAt === undefined || Number.isSafeInteger(stoppedAt))
  )
}
