import { isRecord, readString } from '../hook-types'

/** Wrapper text Claude records as user turns but the person never typed. */
const NOT_TYPED = /^(?:<command-|<local-command|<system-reminder>|<task-notification>|Caveat:)/

function typedText(content: unknown): string | null {
  if (typeof content === 'string') {
    return content
  }
  if (!Array.isArray(content)) {
    return null
  }
  // A tool_result block means this "user" turn is a tool answer, not a request.
  if (content.some((block) => isRecord(block) && block.type === 'tool_result')) {
    return null
  }
  const text = content
    .map((block) =>
      isRecord(block) && block.type === 'text' ? (readString(block.text) ?? '') : ''
    )
    .join('\n')
  return text || null
}

/**
 * The newest request the person typed, from the tail of a Claude transcript (JSONL). Used when the
 * session journal has none, e.g. hooks installed mid-session; a torn first line is skipped.
 */
export function lastUserRequestFromTranscript(tail: string | null): string | null {
  if (!tail) {
    return null
  }
  const lines = tail.split('\n')
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index].trim()
    if (!line.startsWith('{')) {
      continue
    }
    let entry: unknown
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    if (
      !isRecord(entry) ||
      entry.type !== 'user' ||
      entry.isMeta === true ||
      !isRecord(entry.message)
    ) {
      continue
    }
    const text = typedText(entry.message.content)?.trim()
    if (text && !NOT_TYPED.test(text)) {
      return text
    }
  }
  return null
}
