import { describe, expect, it } from 'vitest'
import {
  NATIVE_CHAT_OUTLINE_AXIS_BARE_CLASS,
  NATIVE_CHAT_OUTLINE_AXIS_INSET_CLASS,
  nativeChatTranscriptOuterClass
} from './native-chat-appearance-style'

function units(className: string, utility: string): number {
  const match = new RegExp(`(?:^|[\\s:])${utility}-(\\d+)(?:\\s|$)`).exec(className)
  if (!match) {
    throw new Error(`${utility} not in ${className}`)
  }
  return Number(match[1])
}

describe('outline axis', () => {
  // The transcript is centred between its two paddings, so its middle sits (right - left) / 2
  // spacing units left of the pane's. The composer stack must shift by the same amount: a wrapper
  // with no padding of its own by the full difference, one that already has a 4-unit inset by that
  // difference plus the inset.
  it('puts the composer stack on the transcript axis', () => {
    const transcript = nativeChatTranscriptOuterClass(true, true)
    const shift = (units(transcript, 'pr') - units(transcript, 'pl')) / 2
    expect(units(NATIVE_CHAT_OUTLINE_AXIS_BARE_CLASS, 'pr') / 2).toBe(shift)
    expect(units(NATIVE_CHAT_OUTLINE_AXIS_INSET_CLASS, 'pr') - 4).toBe(shift * 2)
  })

  it('only applies while the outline is open', () => {
    for (const className of [
      NATIVE_CHAT_OUTLINE_AXIS_BARE_CLASS,
      NATIVE_CHAT_OUTLINE_AXIS_INSET_CLASS
    ]) {
      expect(className).toContain(':has([data-native-chat-outline])')
    }
  })

  it('leaves the transcript centred when there is no outline', () => {
    expect(nativeChatTranscriptOuterClass(true)).toBe('px-9 pt-10 pb-10')
    expect(nativeChatTranscriptOuterClass(false)).toBe('px-3 pt-10 pb-10 sm:px-4')
  })
})
