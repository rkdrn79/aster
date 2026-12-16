import { describe, expect, it } from 'vitest'
import { bibliographyHasKey, bibliographyWithEntry } from './research-library-bibliography-add'

describe('Library bibliography add', () => {
  it('finds an entry by its key whatever its type', () => {
    const text = '@article{ho2020ddpm,\n  title={X}\n}\n@misc{other, title={Y}}'
    expect(bibliographyHasKey(text, 'ho2020ddpm')).toBe(true)
    expect(bibliographyHasKey(text, 'other')).toBe(true)
    expect(bibliographyHasKey(text, 'ho2020')).toBe(false)
    expect(bibliographyHasKey('% @misc{ho2020ddpm,', 'ho2020ddpm')).toBe(true)
  })

  it('appends after the last entry with one blank line', () => {
    expect(bibliographyWithEntry('@misc{a,\n}\n\n\n', '@misc{b,\n}')).toBe(
      '@misc{a,\n}\n\n@misc{b,\n}\n'
    )
    expect(bibliographyWithEntry('', '@misc{b,\n}')).toBe('@misc{b,\n}\n')
  })
})
