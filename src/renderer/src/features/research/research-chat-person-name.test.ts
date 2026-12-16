// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  closedResearchChatName,
  rememberClosedResearchChatName,
  researchChatTabName
} from './research-chat-person-name'

// What the person calls a chat: their rename or the tab's title, never the agent's placeholder, and
// for a chat whose tab was closed, the name it had then.

const tab = {
  label: 'Claude Chat',
  customLabel: null,
  aiVaultTitle: null,
  agentSessionAgent: 'claude'
} as const

beforeEach(() => localStorage.clear())

describe("a chat tab's name", () => {
  it('is the rename first, then the title, then the label', () => {
    expect(researchChatTabName({ ...tab, customLabel: ' Seed sweep ' })).toBe('Seed sweep')
    expect(
      researchChatTabName({
        ...tab,
        aiVaultTitle: { agent: 'claude', sessionId: 's-1', title: 'Seed jobs' }
      })
    ).toBe('Seed jobs')
    expect(researchChatTabName({ ...tab, label: 'Run the seed sweep…' })).toBe(
      'Run the seed sweep…'
    )
  })

  it("is nothing while the tab carries only its agent's placeholder", () => {
    expect(researchChatTabName(tab)).toBeNull()
  })
})

describe('the name a closed chat had', () => {
  it('is kept for two weeks and then forgotten', () => {
    const closedAt = Date.parse('2026-12-01T00:00:00Z')
    rememberClosedResearchChatName('s-1', 'Seed sweep', closedAt)
    expect(closedResearchChatName('s-1', closedAt + 13 * 24 * 60 * 60_000)).toBe('Seed sweep')
    expect(closedResearchChatName('s-1', closedAt + 15 * 24 * 60 * 60_000)).toBeNull()
    expect(closedResearchChatName('s-other')).toBeNull()
  })

  it('keeps the newest hundred', () => {
    for (let index = 0; index < 105; index += 1) {
      rememberClosedResearchChatName(`s-${index}`, `Chat ${index}`, 1000 + index)
    }
    expect(closedResearchChatName('s-104', 2000)).toBe('Chat 104')
    expect(closedResearchChatName('s-0', 2000)).toBeNull()
  })
})
