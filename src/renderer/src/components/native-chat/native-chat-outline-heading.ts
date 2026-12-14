import { isAsterAuthoredMessageText } from '../../../../shared/aster-context-block'

const HEADING_LIMIT = 64
// Rail text is whitespace-collapsed, so a context block is one run: fence, info, body, fence.
const CONTEXT_BLOCK = /(`{3,})aster-context\b[\s\S]*?\1/g
const LEADING_MARKERS = /^(?:(?:#{1,6}|>|[-*+]|\d+[.)])\s+)+/
const INLINE_MARKERS = /[*_`~]+/g
const LINK = /\[([^\]]*)\]\([^)]*\)/g
const SENTENCE_END = /[.!?。！？](\s|$)/

/**
 * A short heading for one user message in the outline: the request without Aster's context
 * blocks or markdown marks, cut at its first sentence and to the outline's width.
 */
export function nativeChatOutlineHeading(text: string): string {
  const plain = text
    .replace(CONTEXT_BLOCK, ' ')
    .replace(LINK, '$1')
    .replace(INLINE_MARKERS, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(LEADING_MARKERS, '')
  const sentenceEnd = plain.search(SENTENCE_END)
  const sentence = sentenceEnd > 0 ? plain.slice(0, sentenceEnd + 1) : plain
  return sentence.length > HEADING_LIMIT
    ? `${sentence.slice(0, HEADING_LIMIT - 1).trimEnd()}…`
    : sentence
}

/**
 * Whether a user message belongs in the outline and rail: the person's own requests, not the
 * messages Aster writes into the chat (a handoff seed, a watch wake-up, a proposal verdict).
 */
export function isNativeChatOutlineText(text: string): boolean {
  return !isAsterAuthoredMessageText(text)
}
