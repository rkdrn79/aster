// Ported from oh-my-hermes src/routing/lexical_shortlist.py (MIT, (c) 2026 oh-my-hermes contributors):
// the BM25 constants, field weights, English stopwords and stemmer, the Hangul bigram rule with its
// "줘" request ending and stopwords, the anchor document-frequency cap and the score floor.

/** BM25 constants, the textbook defaults. */
export const BM25_K1 = 1.2
export const BM25_B = 0.75
/** A word more than this many entries use says nothing about which entry a message wants. */
export const ANCHOR_MAX_DOCUMENT_FREQUENCY = 8
/** Below this BM25 score an entry shares too little with the message to be offered at all. */
export const LEXICAL_SCORE_FLOOR = 5
/** One anchor word admits an entry only at this score; two anchors admit it at the floor. */
export const SINGLE_ANCHOR_MIN_SCORE = 10

/** A word in an entry's name says the most; trigger and situation words are what users say. */
export const FIELD_WEIGHTS = { name: 3, triggers: 2, situation: 2, description: 1 } as const

export type LexicalField = keyof typeof FIELD_WEIGHTS

const LEXICAL_FIELDS: readonly LexicalField[] = ['name', 'triggers', 'situation', 'description']

export const STOPWORDS: ReadonlySet<string> = new Set(
  `a an the this that these those our my your its it i we you me us them they he she him her
  to of for in on at by with from into onto about as and or but if then so than too very
  is are was were be been being am do does did done doing have has had having
  can could should would will shall may might must not no yes
  what which who whom whose when where why how all any some each every both either neither
  just also more most less much many here there please let lets make get got go going want
  need needs help tell give show see look like thing things something anything someone
  stuff it's i'm i've i'd we're we've don't can't won't isn't doesn't didn't there's that's
  skill skills workflow workflows use used using uses while again once now then
  one two up down out over under off only own same other such via per etc e.g i.e
  aster`.split(/\s+/)
)

const STEM_EXCEPTIONS: ReadonlySet<string> = new Set([
  'series',
  'species',
  'news',
  'does',
  'goes',
  'yes',
  'this',
  'thus',
  'bus',
  'gas',
  'lens',
  'atlas'
])

/** Folds common English inflections so a word's forms meet; the stem need not be a word. */
export function stem(word: string): string {
  if (STEM_EXCEPTIONS.has(word)) {
    return word
  }
  let token = word
  if (token.length > 4 && token.endsWith('ies')) {
    return `${token.slice(0, -3)}y`
  }
  if (token.length > 4 && /(?:sses|xes|zes|ches|shes)$/.test(token)) {
    token = token.slice(0, -2)
  } else if (token.length > 3 && token.endsWith('s') && !/(?:ss|us|is)$/.test(token)) {
    token = token.slice(0, -1)
  }
  for (const suffix of ['ing', 'ed']) {
    if (token.length > suffix.length + 3 && token.endsWith(suffix)) {
      let base = token.slice(0, -suffix.length)
      if (base.length > 2 && base.at(-1) === base.at(-2) && !'lsz'.includes(base.at(-1) ?? '')) {
        base = base.slice(0, -1)
      }
      token = base
      break
    }
  }
  if (token.length > 4 && token.endsWith('e') && !token.endsWith('ee')) {
    token = token.slice(0, -1)
  }
  return token
}

/** ASCII content words of `text`, stopworded and stemmed, in order. */
export function lexicalTerms(text: string): string[] {
  const terms: string[] = []
  for (const raw of text
    .normalize('NFKC')
    .toLowerCase()
    .split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOPWORDS.has(raw)) {
      continue
    }
    terms.push(stem(raw))
  }
  return terms
}

const HANGUL_RUN = /[가-힣]+/g
/** The request ending "-줘" closes most Korean requests, so a bigram ending in it means nothing. */
export const HANGUL_REQUEST_ENDING = '줘'
export const HANGUL_STOPWORDS: ReadonlySet<string> = new Set(
  `만들 들어 도와 보여 알려 싶어 있어 해서 아서 어서 하고 하는 해주 주세 세요 어주
  이거 그거 저거 어떻 떻게 어떤 우리 지금 오늘 너무 으로 에서 확인
  다시 좀더 해봐 봐줘`.split(/\s+/)
)

/** Hangul syllable bigrams inside each run of syllables, request filler dropped, unique. */
export function hangulTerms(text: string): string[] {
  const terms = new Set<string>()
  for (const run of text.normalize('NFKC').match(HANGUL_RUN) ?? []) {
    // Why: a one-syllable run ("런", "잡") is a whole word in Korean triggers.
    if (run.length === 1) {
      terms.add(run)
      continue
    }
    for (let start = 0; start < run.length - 1; start++) {
      const bigram = run.slice(start, start + 2)
      if (bigram[1] !== HANGUL_REQUEST_ENDING && !HANGUL_STOPWORDS.has(bigram)) {
        terms.add(bigram)
      }
    }
  }
  return [...terms].sort()
}

/** Both term kinds of `text`: English stems and Hangul bigrams. */
export function queryTerms(text: string): Set<string> {
  return new Set([...lexicalTerms(text), ...hangulTerms(text)])
}

export type LexicalDocument = {
  id: string
  fields: Partial<Record<LexicalField, string>>
  /** Words a user says about this entry (name, triggers, situation); only these anchor it. */
  anchorFields: readonly LexicalField[]
}

type IndexedDocument = {
  id: string
  weights: Map<string, number>
  length: number
  anchors: Set<string>
}

export type LexicalIndex = {
  documents: readonly IndexedDocument[]
  idf: ReadonlyMap<string, number>
  frequency: ReadonlyMap<string, number>
  averageLength: number
}

function fieldTerms(text: string): Set<string> {
  return queryTerms(text)
}

export function buildLexicalIndex(documents: readonly LexicalDocument[]): LexicalIndex {
  const indexed: IndexedDocument[] = []
  const frequency = new Map<string, number>()
  for (const document of documents) {
    const weights = new Map<string, number>()
    const anchors = new Set<string>()
    let length = 0
    for (const field of LEXICAL_FIELDS) {
      const text = document.fields[field]
      if (!text) {
        continue
      }
      // Why once per field: a long description that repeats a word must not outweigh a name.
      for (const term of fieldTerms(text)) {
        weights.set(term, (weights.get(term) ?? 0) + FIELD_WEIGHTS[field])
        length += FIELD_WEIGHTS[field]
        if (document.anchorFields.includes(field)) {
          anchors.add(term)
        }
      }
    }
    for (const term of weights.keys()) {
      frequency.set(term, (frequency.get(term) ?? 0) + 1)
    }
    indexed.push({ id: document.id, weights, length, anchors })
  }
  const count = indexed.length
  const idf = new Map<string, number>()
  for (const [term, df] of frequency) {
    idf.set(term, Math.log((count - df + 0.5) / (df + 0.5) + 1))
  }
  const averageLength = indexed.reduce((sum, document) => sum + document.length, 0) / (count || 1)
  return { documents: indexed, idf, frequency, averageLength }
}

export type LexicalHit = {
  id: string
  score: number
  /** Message words that anchor this entry: said about it, and used by few entries. */
  anchors: string[]
}

/** Every entry sharing a content word with the message, best first; ties break on id. */
export function rankLexical(index: LexicalIndex, message: string): LexicalHit[] {
  const query = [...queryTerms(message)].sort()
  if (query.length === 0) {
    return []
  }
  const hits: LexicalHit[] = []
  for (const document of index.documents) {
    const norm = BM25_K1 * (1 - BM25_B + (BM25_B * document.length) / (index.averageLength || 1))
    let score = 0
    const anchors: string[] = []
    for (const term of query) {
      const weight = document.weights.get(term)
      if (!weight) {
        continue
      }
      score += ((index.idf.get(term) ?? 0) * weight * (BM25_K1 + 1)) / (weight + norm)
      if (
        document.anchors.has(term) &&
        (index.frequency.get(term) ?? 0) <= ANCHOR_MAX_DOCUMENT_FREQUENCY
      ) {
        anchors.push(term)
      }
    }
    if (score > 0) {
      hits.push({ id: document.id, score: Math.round(score * 1e6) / 1e6, anchors })
    }
  }
  return hits.sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
}

/** O2's admission: two anchor words, or one anchor with a strong score, above the floor. */
export function isAdmitted(hit: LexicalHit): boolean {
  if (hit.score < LEXICAL_SCORE_FLOOR) {
    return false
  }
  return (
    hit.anchors.length >= 2 || (hit.anchors.length === 1 && hit.score >= SINGLE_ANCHOR_MIN_SCORE)
  )
}
