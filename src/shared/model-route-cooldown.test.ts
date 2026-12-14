import { describe, expect, it } from 'vitest'
import { ModelCooldowns, earliestReturn, nextAvailableIndex } from './model-route-cooldown'

function clock(start = 1_000_000) {
  let now = start
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms
    }
  }
}

describe('ModelCooldowns', () => {
  it('rests a rate-limited model until the provider reset, then lets it back', () => {
    const time = clock()
    const cooldowns = new ModelCooldowns(time.now)
    const reset = time.now() + 5 * 60_000
    expect(cooldowns.arm('claude', 'fable', 'rate_limit', reset)).toEqual({
      until: reset,
      source: 'provider_reset'
    })
    expect(cooldowns.isResting('claude', 'fable')).toBe(true)
    expect(cooldowns.isResting('claude', 'opus')).toBe(false)
    time.advance(5 * 60_000 + 1)
    expect(cooldowns.isResting('claude', 'fable')).toBe(false)
  })

  it('backs off 60 s, 2 min, 4 min when no reset is given, capped at 4 h', () => {
    const time = clock()
    const cooldowns = new ModelCooldowns(time.now)
    const waits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(() => {
      const wait = cooldowns.arm('codex', 'gpt-5.6-sol', 'rate_limit')!.until - time.now()
      time.advance(wait + 1)
      return wait
    })
    expect(waits.slice(0, 3)).toEqual([60_000, 120_000, 240_000])
    expect(waits.at(-1)).toBe(4 * 60 * 60_000)
  })

  it('backs a busy server off in seconds and starts small again after a success', () => {
    const time = clock()
    const cooldowns = new ModelCooldowns(time.now)
    expect(cooldowns.arm('claude', 'opus', 'overloaded')!.until - time.now()).toBe(30_000)
    time.advance(30_001)
    expect(cooldowns.arm('claude', 'opus', 'overloaded')!.until - time.now()).toBe(60_000)
    cooldowns.recovered('claude', 'opus')
    time.advance(60_001)
    expect(cooldowns.arm('claude', 'opus', 'overloaded')!.until - time.now()).toBe(30_000)
  })

  it('keeps a model out for hours when the account cannot use it or it does not exist', () => {
    const time = clock()
    const cooldowns = new ModelCooldowns(time.now)
    expect(cooldowns.arm('codex', 'gpt-9', 'model_entitlement')!.source).toBe('rejected')
    time.advance(60 * 60_000)
    expect(cooldowns.isResting('codex', 'gpt-9')).toBe(true)
    time.advance(12 * 60 * 60_000)
    expect(cooldowns.isResting('codex', 'gpt-9')).toBe(false)
  })

  it('rests a billing wall for an hour when no reset is named, and ignores other reasons', () => {
    const time = clock()
    const cooldowns = new ModelCooldowns(time.now)
    expect(cooldowns.arm('claude', 'fable', 'billing')!.until - time.now()).toBe(60 * 60_000)
    expect(cooldowns.arm('claude', 'haiku', 'content_policy_blocked')).toBeNull()
    expect(cooldowns.isResting('claude', 'haiku')).toBe(false)
  })

  it('never shortens a rest it already has', () => {
    const time = clock()
    const cooldowns = new ModelCooldowns(time.now)
    cooldowns.arm('claude', 'fable', 'rate_limit', time.now() + 3_600_000)
    const kept = cooldowns.arm('claude', 'fable', 'rate_limit', time.now() + 60_000)
    expect(kept?.until).toBe(time.now() + 3_600_000)
  })
})

describe('walking a chain past resting models', () => {
  const chain = [{ model: 'fable' }, { model: 'opus' }, { model: 'sonnet' }]

  it('skips resting entries and reports when none is left', () => {
    const time = clock()
    const cooldowns = new ModelCooldowns(time.now)
    cooldowns.arm('claude', 'opus', 'rate_limit', time.now() + 600_000)
    expect(nextAvailableIndex('claude', chain, 1, cooldowns)).toBe(2)
    cooldowns.arm('claude', 'sonnet', 'overloaded')
    expect(nextAvailableIndex('claude', chain, 1, cooldowns)).toBe(-1)
    expect(earliestReturn('claude', chain, cooldowns)).toBe(time.now() + 30_000)
  })
})
