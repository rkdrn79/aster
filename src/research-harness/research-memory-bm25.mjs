// A harness copy of the BM25 in src/cli/agent-hooks/skill-routing/lexical.ts (ported there from
// oh-my-hermes src/routing/lexical_shortlist.py, MIT, (c) 2026 oh-my-hermes contributors): the
// harness is plain ESM and cannot import that TypeScript. The terms, stopwords and constants must
// stay equal; src/cli/agent-hooks/skill-routing/memory-bm25-parity.test.ts compares the two.

export const BM25_K1 = 1.2
export const BM25_B = 0.75
/** A match counts as strong, enough to surface unasked, with this score and this many shared terms. */
export const STRONG_MIN_SCORE = 3
export const STRONG_MIN_TERMS = 2

/** A word in a summary says the most; tags and the scope are what people label things with. */
export const FIELD_WEIGHTS = { summary: 3, tags: 2, scope: 1 }

export const STOPWORDS = new Set(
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

const STEM_EXCEPTIONS = new Set([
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
export function stem(word) {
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

export function lexicalTerms(text) {
  const terms = []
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

// Why escapes: a regex literal stays as written in the ASCII-only server bundle. Hangul syllables.
const HANGUL_RUN = /[\uAC00-\uD7A3]+/g
export const HANGUL_REQUEST_ENDING = '줘'
export const HANGUL_STOPWORDS = new Set(
  `만들 들어 도와 보여 알려 싶어 있어 해서 아서 어서 하고 하는 해주 주세 세요 어주
  이거 그거 저거 어떻 떻게 어떤 우리 지금 오늘 너무 으로 에서 확인
  다시 좀더 해봐 봐줘`.split(/\s+/)
)

/** Hangul syllable bigrams inside each run of syllables, request filler dropped, unique. */
export function hangulTerms(text) {
  const terms = new Set()
  for (const run of text.normalize('NFKC').match(HANGUL_RUN) ?? []) {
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

export function queryTerms(text) {
  return new Set([...lexicalTerms(text), ...hangulTerms(text)])
}

/** `documents`: `{ id, fields: { summary?, tags?, scope? } }`. */
export function buildIndex(documents) {
  const indexed = []
  const frequency = new Map()
  for (const document of documents) {
    const weights = new Map()
    let length = 0
    for (const [field, weight] of Object.entries(FIELD_WEIGHTS)) {
      const text = document.fields[field]
      if (!text) {
        continue
      }
      for (const term of queryTerms(text)) {
        weights.set(term, (weights.get(term) ?? 0) + weight)
        length += weight
      }
    }
    for (const term of weights.keys()) {
      frequency.set(term, (frequency.get(term) ?? 0) + 1)
    }
    indexed.push({ id: document.id, weights, length })
  }
  const count = indexed.length
  const idf = new Map()
  for (const [term, df] of frequency) {
    idf.set(term, Math.log((count - df + 0.5) / (df + 0.5) + 1))
  }
  const averageLength = indexed.reduce((sum, document) => sum + document.length, 0) / (count || 1)
  return { documents: indexed, idf, averageLength }
}

/** Every document sharing a content word with `message`, best first; ties break on id. */
export function rankIndex(index, message) {
  const query = [...queryTerms(message)].sort()
  if (query.length === 0) {
    return []
  }
  const hits = []
  for (const document of index.documents) {
    const norm = BM25_K1 * (1 - BM25_B + (BM25_B * document.length) / (index.averageLength || 1))
    let score = 0
    const matched = []
    for (const term of query) {
      const weight = document.weights.get(term)
      if (!weight) {
        continue
      }
      score += ((index.idf.get(term) ?? 0) * weight * (BM25_K1 + 1)) / (weight + norm)
      matched.push(term)
    }
    if (score > 0) {
      hits.push({ id: document.id, score: Math.round(score * 1e6) / 1e6, matched })
    }
  }
  return hits.sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
}

export function isStrongMatch(hit) {
  return hit.matched.length >= STRONG_MIN_TERMS && hit.score >= STRONG_MIN_SCORE
}
