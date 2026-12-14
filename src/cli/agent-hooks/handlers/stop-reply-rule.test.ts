import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from '../agent-hook-harness.test-fixture'
import { parseAgentRules } from '../hook-data'

// A Stop rule with no named check reads the agent's last reply: `unverified-result-words-reply`
// warns once, and the Stop that Claude re-runs while continuing for it (stop_hook_active) is skipped.
const RULES = parseAgentRules(
  JSON.parse(
    readFileSync(join(__dirname, '..', '..', '..', '..', 'resources', 'agent-rules.json'), 'utf8')
  )
)

let harness: HookHarness

beforeEach(() => {
  harness = createHookHarness()
  harness.services.rules = () => RULES
  harness.services.routing = () => []
})

afterEach(() => harness.dispose())

async function stopOutput(reply: string | undefined, extra: Record<string, unknown> = {}) {
  const input = capturedInput('Stop', undefined, {
    ...(reply === undefined ? {} : { last_assistant_message: reply }),
    ...extra
  })
  return JSON.parse((await harness.run(input)).stdout)
}

describe('unverified-result-words-reply', () => {
  it('blocks Stop once, naming the word and the stage fix', async () => {
    const blocked = await stopOutput('I reproduced the baseline and the gain is significant.')
    expect(blocked.decision).toBe('block')
    expect(blocked.reason).toContain('Aster rule unverified-result-words-reply')
    expect(blocked.reason).toContain('Your reply says "reproduced"')
    expect(blocked.reason).toContain('aster research evidence')
  })

  it('does not block again while Claude continues for that block', async () => {
    const again = await stopOutput('We reproduced it.', { stop_hook_active: true })
    expect(again).toEqual({})
  })

  it('lets a reply without result words, or without any text, finish', async () => {
    expect(await stopOutput('The run finished and its metrics were recorded.')).toEqual({})
    expect(await stopOutput(undefined)).toEqual({})
  })

  it('catches the Korean result words too', async () => {
    const blocked = await stopOutput('기준선을 재현했다.')
    expect(blocked.decision).toBe('block')
  })
})
