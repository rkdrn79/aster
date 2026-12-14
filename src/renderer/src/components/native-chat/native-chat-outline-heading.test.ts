import { describe, expect, it } from 'vitest'
import { isNativeChatOutlineText, nativeChatOutlineHeading } from './native-chat-outline-heading'

describe('nativeChatOutlineHeading', () => {
  it('keeps the first sentence of the request', () => {
    expect(nativeChatOutlineHeading('Rerun the ablation with seed 3. Then compare it.')).toBe(
      'Rerun the ablation with seed 3.'
    )
  })

  it("drops Aster's context blocks and markdown marks", () => {
    expect(
      nativeChatOutlineHeading(
        '## Fix the **encoder** figure ```aster-context open panels viewing: figure "enc" ```'
      )
    ).toBe('Fix the encoder figure')
    expect(nativeChatOutlineHeading('- see [the plot](aster://panel/figures) now')).toBe(
      'see the plot now'
    )
  })

  it('clips long requests to the outline width', () => {
    const heading = nativeChatOutlineHeading('word '.repeat(40))
    expect(heading.length).toBe(64)
    expect(heading.endsWith('…')).toBe(true)
  })
})

describe('isNativeChatOutlineText', () => {
  it("keeps the person's requests", () => {
    expect(isNativeChatOutlineText('Rerun the ablation with seed 3.')).toBe(true)
    expect(isNativeChatOutlineText('Why does [Aster] show twice?')).toBe(true)
  })

  it('leaves out the messages Aster wrote into the chat', () => {
    expect(
      isNativeChatOutlineText('[Aster] This chat moved to a fresh session to free context.')
    ).toBe(false)
    expect(isNativeChatOutlineText('[Aster job watch w-2] SLURM job 7 finished')).toBe(false)
    expect(isNativeChatOutlineText('  [Aster] The user approved proposal p-1.')).toBe(false)
  })
})
