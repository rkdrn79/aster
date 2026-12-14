// Source: the cooldown shape follows Hermes Agent's `agent/fallback_cooldown.py` (NousResearch/hermes-agent,
// MIT, (c) 2025 Nous Research): a rate-limited model rests until the provider's reset time, else it backs
// off 60 s, 2 min, 4 min ... up to 4 h; a model the account cannot use stays out for the session.
// See THIRD_PARTY_NOTICES.md.

import type { ModelRefusalReason } from './model-refusal-classifier'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

const RATE_BACKOFF_BASE_MS = MINUTE
const RATE_BACKOFF_CAP_MS = 4 * HOUR
const OVERLOAD_BACKOFF_BASE_MS = 30_000
const OVERLOAD_BACKOFF_CAP_MS = 10 * MINUTE
/** A billing wall that names no reset: long, because money does not come back in a minute. */
const BILLING_COOLDOWN_MS = HOUR
/** A model the account cannot use or that does not exist: out until the host restarts or this long passes. */
const REJECTED_COOLDOWN_MS = 12 * HOUR

export type ModelCooldownSource = 'provider_reset' | 'backoff' | 'rejected'

export type ModelCooldown = {
  until: number
  source: ModelCooldownSource
}

const keyOf = (provider: string, model: string): string => `${provider}\u0000${model}`

/** Which models are resting, per provider and model. In memory: a restart forgets it, which is safe. */
export class ModelCooldowns {
  private readonly resting = new Map<string, ModelCooldown>()
  private readonly strikes = new Map<string, number>()

  constructor(private readonly now: () => number = Date.now) {}

  /** Puts a model out after a refusal. A provider reset time wins over a backoff. */
  arm(
    provider: string,
    model: string,
    reason: ModelRefusalReason,
    resetAtMs?: number
  ): ModelCooldown | null {
    const now = this.now()
    const key = keyOf(provider, model)
    let cooldown: ModelCooldown
    if (reason === 'model_not_found' || reason === 'model_entitlement') {
      cooldown = { until: now + REJECTED_COOLDOWN_MS, source: 'rejected' }
    } else if (resetAtMs !== undefined && resetAtMs > now) {
      cooldown = { until: resetAtMs, source: 'provider_reset' }
    } else if (reason === 'billing') {
      cooldown = { until: now + BILLING_COOLDOWN_MS, source: 'backoff' }
    } else if (
      reason === 'rate_limit' ||
      reason === 'upstream_rate_limit' ||
      reason === 'overloaded'
    ) {
      const strike = this.strikes.get(key) ?? 0
      this.strikes.set(key, strike + 1)
      const overloaded = reason === 'overloaded'
      const base = overloaded ? OVERLOAD_BACKOFF_BASE_MS : RATE_BACKOFF_BASE_MS
      const cap = overloaded ? OVERLOAD_BACKOFF_CAP_MS : RATE_BACKOFF_CAP_MS
      cooldown = { until: now + Math.min(base * 2 ** strike, cap), source: 'backoff' }
    } else {
      return null
    }
    const current = this.resting.get(key)
    if (current && current.until > cooldown.until) {
      return current
    }
    this.resting.set(key, cooldown)
    return cooldown
  }

  /** The model came back (a turn on it succeeded): its next backoff starts small again. */
  recovered(provider: string, model: string): void {
    this.strikes.delete(keyOf(provider, model))
  }

  restingUntil(provider: string, model: string): ModelCooldown | null {
    const key = keyOf(provider, model)
    const cooldown = this.resting.get(key)
    if (!cooldown) {
      return null
    }
    if (cooldown.until <= this.now()) {
      this.resting.delete(key)
      return null
    }
    return cooldown
  }

  isResting(provider: string, model: string): boolean {
    return this.restingUntil(provider, model) !== null
  }
}

/**
 * The next chain index at or after `from` whose model is not resting; -1 when none is. A model that
 * is resting only until its provider's reset is skipped now and usable once the reset has passed.
 */
export function nextAvailableIndex(
  provider: string,
  chain: readonly { model: string }[],
  from: number,
  cooldowns: ModelCooldowns
): number {
  for (let index = Math.max(0, from); index < chain.length; index += 1) {
    if (!cooldowns.isResting(provider, chain[index].model)) {
      return index
    }
  }
  return -1
}

/** The soonest a resting model in the chain is usable again, or null when none rests. */
export function earliestReturn(
  provider: string,
  chain: readonly { model: string }[],
  cooldowns: ModelCooldowns
): number | null {
  let earliest: number | null = null
  for (const { model } of chain) {
    const until = cooldowns.restingUntil(provider, model)?.until
    if (until !== undefined && (earliest === null || until < earliest)) {
      earliest = until
    }
  }
  return earliest
}
