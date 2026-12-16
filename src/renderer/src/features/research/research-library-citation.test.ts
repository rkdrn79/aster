import { describe, expect, it } from 'vitest'
import {
  paperBibtex,
  paperBibtexKey,
  paperCiteCommand,
  papersBibtexFile
} from './research-library-citation'

const ddpm = {
  title: 'Denoising Diffusion Probabilistic Models',
  authors: 'Jonathan Ho, Ajay Jain, Pieter Abbeel',
  year: 2020,
  venue: 'NeurIPS',
  arxivId: '2006.11239'
}

describe('Library citations', () => {
  it('cites a paper by the key its .bib entry has', () => {
    expect(paperBibtexKey({ ...ddpm, bibtexKey: 'ho2020ddpm' })).toBe('ho2020ddpm')
    expect(paperCiteCommand({ ...ddpm, bibtexKey: 'ho2020ddpm' })).toBe('\\cite{ho2020ddpm}')
    expect(paperBibtex({ ...ddpm, bibtexKey: 'ho2020ddpm' })).toMatch(/^@misc\{ho2020ddpm,/)
  })

  it('makes a key from author, year and first long title word when there is none', () => {
    expect(paperBibtexKey(ddpm)).toBe('ho2020denoising')
  })

  it('writes "et al." as BibTeX others', () => {
    const entry = paperBibtex({ ...ddpm, authors: 'Ashish Vaswani, Noam Shazeer, et al.' })
    expect(entry).toContain('author = {Ashish Vaswani and Noam Shazeer and others}')
  })

  it('gives papers that would share a key distinct keys in one file', () => {
    const file = papersBibtexFile([ddpm, { ...ddpm }, { ...ddpm, bibtexKey: 'custom' }])
    const keys = [...file.matchAll(/^@\w+\{([^,]+),/gm)].map((match) => match[1])
    expect(keys).toEqual(['ho2020denoising', 'ho2020denoisingb', 'custom'])
    expect(file.endsWith('}\n')).toBe(true)
  })
})
