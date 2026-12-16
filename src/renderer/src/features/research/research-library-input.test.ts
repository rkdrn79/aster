import { describe, expect, it } from 'vitest'
import { paperMentionFromInput, paperMentionFromPaste } from './research-library-input'

describe('Library add input', () => {
  it.each([
    ['2006.11239', 'arxiv:2006.11239'],
    ['arXiv:2006.11239v2', 'arxiv:2006.11239'],
    ['https://arxiv.org/abs/2006.11239', 'arxiv:2006.11239'],
    ['https://arxiv.org/pdf/2006.11239.pdf', 'arxiv:2006.11239'],
    ['https://www.alphaxiv.org/abs/2006.11239', 'arxiv:2006.11239'],
    ['10.1145/3292500.3330701', 'doi:10.1145/3292500.3330701'],
    ['doi:10.1145/3292500.3330701', 'doi:10.1145/3292500.3330701'],
    ['https://doi.org/10.1145/3292500.3330701', 'doi:10.1145/3292500.3330701'],
    ['https://dl.acm.org/doi/10.1145/3292500.3330701', 'doi:10.1145/3292500.3330701'],
    ['  see https://arxiv.org/abs/2006.11239 please', 'arxiv:2006.11239']
  ])('reads %s', (input, key) => {
    expect(paperMentionFromInput(input)?.key).toBe(key)
  })

  it('finds nothing in text that names no paper', () => {
    expect(paperMentionFromInput('')).toBeNull()
    expect(paperMentionFromInput('a note about diffusion')).toBeNull()
    expect(paperMentionFromInput('https://example.com/paper.pdf')).toBeNull()
  })

  it('treats a paste as a reference only when it is one short line', () => {
    expect(paperMentionFromPaste('10.1145/3292500.3330701\n')?.kind).toBe('doi')
    expect(paperMentionFromPaste('arXiv:2006.11239')?.kind).toBe('arxiv')
    expect(paperMentionFromPaste('See 10.1145/3292500.3330701 for details')).toBeNull()
    expect(paperMentionFromPaste('2006.11239\n2410.12345')).toBeNull()
  })
})
