import { describe, expect, it } from 'vitest'
import {
  BM25_B,
  BM25_K1,
  HANGUL_REQUEST_ENDING,
  HANGUL_STOPWORDS,
  STOPWORDS,
  hangulTerms,
  lexicalTerms,
  queryTerms,
  stem
} from '../../../research-harness/research-memory-bm25.mjs'
import * as routing from './lexical'

// The memory recall in the research harness copies this folder's BM25 terms; they must not drift.
describe('memory BM25 parity with the skill router', () => {
  it('shares constants, stopwords and the request ending', () => {
    expect([BM25_K1, BM25_B]).toEqual([routing.BM25_K1, routing.BM25_B])
    expect([...STOPWORDS].sort()).toEqual([...routing.STOPWORDS].sort())
    expect([...HANGUL_STOPWORDS].sort()).toEqual([...routing.HANGUL_STOPWORDS].sort())
    expect(HANGUL_REQUEST_ENDING).toBe(routing.HANGUL_REQUEST_ENDING)
  })

  it('turns the same text into the same terms', () => {
    for (const text of [
      'Why does bf16 training on r16 need grad clipping?',
      'Series of species were running, tried, and stopped; the lenses fit.',
      '런 결과를 정리해줘 그리고 어제 학습 곡선 확인',
      'LoRA r16 diverges at lr 1e-3 (Run lora-rank/seed-1)'
    ]) {
      expect(lexicalTerms(text)).toEqual(routing.lexicalTerms(text))
      expect(hangulTerms(text)).toEqual(routing.hangulTerms(text))
      expect([...queryTerms(text)].sort()).toEqual([...routing.queryTerms(text)].sort())
    }
    for (const word of ['studies', 'running', 'boxes', 'series', 'training', 'cached']) {
      expect(stem(word)).toBe(routing.stem(word))
    }
  })
})
