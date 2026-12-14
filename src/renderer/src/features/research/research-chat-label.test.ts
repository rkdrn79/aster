import { describe, expect, it } from 'vitest'
import { withAsterContext } from '../../../../shared/aster-context-block'
import {
  researchChatDisplayTitle,
  researchChatTitle,
  researchChatTitleFromPrompt
} from './research-chat-label'

describe('research chat titles', () => {
  it('names a chat by its parts, clipping each one alone', () => {
    expect(researchChatTitle('Denoiser samples', 'agent')).toBe('Denoiser samples · agent')
    const long = researchChatTitle('x'.repeat(80), 'agent')
    expect(long.endsWith('… · agent')).toBe(true)
    expect(researchChatTitle('', 'Writing agent')).toBe('Writing agent')
  })

  it('takes a reading chat title from the context label, never the prompt text', () => {
    const prompt = withAsterContext('Summarize this paper.', {
      label: 'Attention Is All You Need',
      body: 'PDF: "/private/var/folders/x/paper.pdf"'
    })
    expect(researchChatTitleFromPrompt(prompt, 'Reading', 'Reading agent')).toBe(
      'Reading · Attention Is All You Need'
    )
    expect(researchChatTitleFromPrompt('Plain question', 'Reading', 'Reading agent')).toBe(
      'Reading agent'
    )
    expect(researchChatTitleFromPrompt(undefined, 'Reading', 'Reading agent')).toBe('Reading agent')
  })
})

describe('research chat display titles', () => {
  const tab = {
    customLabel: null,
    aiVaultTitle: null,
    label: 'Claude Chat',
    agentSessionAgent: 'claude' as const
  }

  it('reads "New chat" while a chat has only its agent\'s placeholder', () => {
    expect(researchChatDisplayTitle(tab)).toBe('New chat')
  })

  it("prefers the chat's own name, then its conversation title, then its label", () => {
    expect(researchChatDisplayTitle({ ...tab, customLabel: 'Seed sweep plan' })).toBe(
      'Seed sweep plan'
    )
    expect(
      researchChatDisplayTitle({
        ...tab,
        aiVaultTitle: { agent: 'claude', sessionId: 's', title: 'Compare block sizes' }
      })
    ).toBe('Compare block sizes')
    expect(researchChatDisplayTitle({ ...tab, label: 'Plan a seed sweep for the candidate' })).toBe(
      'Plan a seed sweep for the candidate'
    )
  })
})
