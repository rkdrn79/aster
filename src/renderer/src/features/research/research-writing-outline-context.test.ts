import { describe, expect, it } from 'vitest'
import { splitAsterContext } from '../../../../shared/aster-context-block'
import {
  WRITING_OUTLINE_CONTEXT_LABEL,
  withWritingOutlineContext
} from './research-writing-outline-context'

describe('the outline setting on a typed message', () => {
  it('leaves the message alone while the setting is off', () => {
    expect(withWritingOutlineContext('Write the intro.', undefined)).toBe('Write the intro.')
    expect(withWritingOutlineContext('Write the intro.', {})).toBe('Write the intro.')
    expect(
      withWritingOutlineContext('Write the intro.', { researchWritingOutlineCheck: false })
    ).toBe('Write the intro.')
  })

  it('attaches the outline flow as a context block when the setting is on', () => {
    const sent = withWritingOutlineContext('Write the intro.', {
      researchWritingOutlineCheck: true
    })
    const split = splitAsterContext(sent)
    expect(split?.request).toBe('Write the intro.')
    expect(split?.contexts).toHaveLength(1)
    expect(split?.contexts[0]?.label).toBe(WRITING_OUTLINE_CONTEXT_LABEL)
    expect(split?.contexts[0]?.body).toContain('check the outline with me before every draft')
    expect(split?.contexts[0]?.body).toContain('skeleton set --review')
  })

  it('keeps the open-panels block beside it, and skips slash commands and empty text', () => {
    const on = { researchWritingOutlineCheck: true }
    const withPanels =
      'Write the intro.\n\n```aster-context open panels\nviewing: manuscript panel\n```'
    expect(splitAsterContext(withWritingOutlineContext(withPanels, on))?.contexts).toHaveLength(2)
    expect(withWritingOutlineContext('/clear', on)).toBe('/clear')
    expect(withWritingOutlineContext('  ', on)).toBe('  ')
  })
})
