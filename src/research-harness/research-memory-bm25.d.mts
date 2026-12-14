export const BM25_K1: number
export const BM25_B: number
export const STRONG_MIN_SCORE: number
export const STRONG_MIN_TERMS: number
export const FIELD_WEIGHTS: Readonly<Record<'summary' | 'tags' | 'scope', number>>
export const STOPWORDS: ReadonlySet<string>
export const HANGUL_STOPWORDS: ReadonlySet<string>
export const HANGUL_REQUEST_ENDING: string
export function stem(word: string): string
export function lexicalTerms(text: string): string[]
export function hangulTerms(text: string): string[]
export function queryTerms(text: string): Set<string>
