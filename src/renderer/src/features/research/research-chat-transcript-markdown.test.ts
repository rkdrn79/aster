import { describe, expect, it } from 'vitest'
import type { NativeChatMessage } from '../../../../shared/native-chat-types'
import {
  researchChatExportFileName,
  researchChatTranscriptMarkdown
} from './research-chat-transcript-markdown'

function message(
  id: string,
  role: NativeChatMessage['role'],
  blocks: NativeChatMessage['blocks']
): NativeChatMessage {
  return { id, role, blocks, timestamp: null, source: 'transcript' }
}

describe('researchChatTranscriptMarkdown', () => {
  it('writes each message under its speaker, with the tools the agent used and no reasoning', () => {
    const markdown = researchChatTranscriptMarkdown(
      [
        message('u1', 'user', [{ type: 'text', text: 'Where does Cand stand?' }]),
        message('r1', 'reasoning', [{ type: 'text', text: 'thinking out loud' }]),
        message('a1', 'assistant', [
          { type: 'tool-call', name: 'Read', input: { file_path: 'paper/main.tex' } },
          { type: 'text', text: '| Run | acc |\n|---|---:|\n| Cand | 85.0% |' }
        ])
      ],
      {
        title: 'Denoiser comparison',
        agentLabel: 'Claude',
        personLabel: 'You',
        exportedAt: new Date(0)
      }
    )
    expect(markdown).toContain('# Denoiser comparison')
    expect(markdown).toContain('## You\n\nWhere does Cand stand?')
    expect(markdown).toContain('## Claude\n\n- Read: `paper/main.tex`\n\n| Run | acc |')
    expect(markdown).not.toContain('thinking out loud')
    expect(markdown.endsWith('\n')).toBe(true)
  })

  it('says when older history was left out', () => {
    const markdown = researchChatTranscriptMarkdown([], {
      title: 'Long chat',
      agentLabel: 'Codex',
      personLabel: 'You',
      exportedAt: new Date(0),
      truncatedNote: 'Earlier messages are not included.'
    })
    expect(markdown).toContain('> Earlier messages are not included.')
  })
})

describe('researchChatExportFileName', () => {
  it('keeps the title, without characters a folder refuses', () => {
    expect(researchChatExportFileName('#long Where: does / it stand?')).toBe(
      'long Where does it stand.md'
    )
    expect(researchChatExportFileName('   ')).toBe('chat.md')
  })
})
