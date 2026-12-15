import { describe, expect, it } from 'vitest'
import {
  knownResearchAgent,
  researchChatAgent,
  researchChatAgentLabel
} from './research-chat-agent'

describe('research chat agent', () => {
  it('names the agent of a structured chat, for every provider the app knows', () => {
    for (const [agent, label] of [
      ['claude', 'Claude'],
      ['codex', 'Codex'],
      ['gemini', 'Gemini'],
      ['pi', 'Pi'],
      ['opencode', 'OpenCode'],
      ['copilot', 'GitHub Copilot'],
      ['cursor', 'Cursor'],
      ['droid', 'Droid']
    ] as const) {
      const tab = { contentType: 'agent-session' as const, agentSessionAgent: agent }
      expect(researchChatAgent(tab)).toBe(agent)
      expect(researchChatAgentLabel(tab)).toBe(label)
    }
  })

  it('has no agent for a chat that does not say, or says something the app has no mark for', () => {
    expect(researchChatAgent({ contentType: 'agent-session' })).toBeNull()
    expect(
      researchChatAgent({ contentType: 'agent-session', agentSessionAgent: 'unknown' })
    ).toBeNull()
    expect(
      researchChatAgent({ contentType: 'agent-session', agentSessionAgent: 'my-own-agent' })
    ).toBeNull()
    expect(
      researchChatAgentLabel({ contentType: 'agent-session', agentSessionAgent: 'my-own-agent' })
    ).toBeNull()
    // A terminal tab is not a structured chat, whatever else it carries.
    expect(researchChatAgent({ contentType: 'terminal', agentSessionAgent: 'claude' })).toBeNull()
  })

  it('accepts only agents it can draw', () => {
    expect(knownResearchAgent('claude')).toBe('claude')
    expect(knownResearchAgent('dsb')).toBe('dsb')
    expect(knownResearchAgent('toString')).toBeNull()
    expect(knownResearchAgent(undefined)).toBeNull()
    expect(knownResearchAgent(7)).toBeNull()
  })
})
