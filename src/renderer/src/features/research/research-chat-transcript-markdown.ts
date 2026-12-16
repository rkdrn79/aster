import type { NativeChatBlock, NativeChatMessage } from '../../../../shared/native-chat-types'
import { nativeChatMessageCopyText } from '@/components/native-chat/native-chat-message-copy-text'

export type ResearchChatTranscriptMeta = {
  title: string
  /** "Claude", "Codex": who answers in the transcript. */
  agentLabel: string
  /** What the reader calls the person, e.g. "You". */
  personLabel: string
  /** When the export was made, for the header line. */
  exportedAt: Date
  /** Older history the host would not page in (a very long chat). */
  truncatedNote?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toolInputHint(input: unknown): string | null {
  if (!isRecord(input)) {
    return null
  }
  const fields = input
  for (const key of ['description', 'file_path', 'path', 'pattern', 'command', 'url', 'query']) {
    const value = fields[key]
    if (typeof value === 'string' && value.trim()) {
      const text = value.trim().replace(/\s+/g, ' ')
      return text.length > 120 ? `${text.slice(0, 117)}…` : text
    }
  }
  return null
}

/** One line per tool the agent used in a message: what a reader skims, not the tool's output. */
function toolLines(blocks: readonly NativeChatBlock[]): string[] {
  return blocks.flatMap((block) => {
    if (block.type !== 'tool-call') {
      return []
    }
    const hint = toolInputHint(block.input)
    return [`- ${block.name}${hint ? `: \`${hint.replace(/`/g, "'")}\`` : ''}`]
  })
}

function timeLabel(timestamp: number | null): string {
  if (timestamp === null) {
    return ''
  }
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? '' : ` · ${date.toLocaleString()}`
}

/**
 * A whole chat as Markdown for the Mac: a title, then each message under its speaker, with the
 * tools the agent used listed under its reply. Reasoning, raw tool output and system rows are left
 * out, as the copy of a single message leaves them out.
 */
export function researchChatTranscriptMarkdown(
  messages: readonly NativeChatMessage[],
  meta: ResearchChatTranscriptMeta
): string {
  const lines: string[] = [
    `# ${meta.title}`,
    '',
    `_${meta.agentLabel} · ${meta.exportedAt.toLocaleString()}_`
  ]
  if (meta.truncatedNote) {
    lines.push('', `> ${meta.truncatedNote}`)
  }
  for (const message of messages) {
    if (message.role !== 'user' && message.role !== 'assistant') {
      continue
    }
    const text = nativeChatMessageCopyText(message).trim()
    const tools = message.role === 'assistant' ? toolLines(message.blocks) : []
    if (!text && tools.length === 0) {
      continue
    }
    const speaker = message.role === 'user' ? meta.personLabel : meta.agentLabel
    lines.push('', `## ${speaker}${timeLabel(message.timestamp)}`, '')
    if (tools.length > 0) {
      lines.push(...tools, '')
    }
    if (text) {
      lines.push(text)
    }
  }
  return `${lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()}\n`
}

/** A file name for the chat: its title, without characters a Mac or Windows folder refuses. */
export function researchChatExportFileName(title: string): string {
  const base = [...title]
    .map((char) => (char.charCodeAt(0) < 32 || '\\/:*?"<>|#'.includes(char) ? ' ' : char))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .trim()
  return `${base || 'chat'}.md`
}
