// Decides which skill references fit what the agent is doing, deterministically and without a
// model: an action (a file it reads or edits, a harness command, a figure kind or paper section)
// first, then the person's words (trigger phrases, then BM25 over the routing table). Pure: the
// handler (handlers/skill-references.ts) owns delivery, dedupe and budgets.
import { compilePattern, matchesGlob } from '../hook-data'
import type { RoutingEntry } from '../hook-types'
import { buildLexicalIndex, isAdmitted, rankLexical, type LexicalIndex } from './lexical'

export type RouteStage = 'kind' | 'path' | 'command' | 'keyword' | 'bm25'

export type RouteConfidence = 'high' | 'medium'

export type RouteCandidate = {
  entry: RoutingEntry
  key: string
  stage: RouteStage
  confidence: RouteConfidence
  /** Machine reason for the decision log; never prompt text. */
  reason: string
  score: number
  /** Lead over the next candidate of another entry. */
  margin: number
}

export type PromptRoute =
  | { standDown: string; candidates: [] }
  | { standDown: null; candidates: RouteCandidate[] }

export function routeKey(entry: Pick<RoutingEntry, 'skill' | 'reference'>): string {
  return entry.reference ? `${entry.skill}#${entry.reference}` : entry.skill
}

// ---------------------------------------------------------------------------------------------
// Prompt stand-down rules

const SMALL_TALK_EN =
  /^(?:hi|hello|hey|yo|thanks|thank you|thx|ty|ok|okay|k|cool|nice|great|good|perfect|awesome|sure|yes|yep|no|nope|lol|haha|good (?:morning|night|job)|see you|bye|got it|sounds good|well done)\b/
const SMALL_TALK_KO =
  /^(?:안녕|고마워|고맙|감사|ㅇㅋ|ㅇㅇ|오케이|좋아|좋네|굿|수고|ㅋㅋ|ㅎㅎ|네|넵|응|아니|잘했|최고)/
const QUESTION_START_EN =
  /^(?:what|who|when|where|why|how|which|is|are|was|does|do|did|can|could|should|would|will)\b/
const QUESTION_END_KO =
  /(?:뭐야|뭐지|뭔가요|인가요|일까|나요|니\?|까\?|어때|언제야|어디야|몇 ?개)\s*\??$/

function contentWordCount(text: string): number {
  return (text.match(/[a-z0-9]+|[가-힣]+/g) ?? []).length
}

/** A greeting, a thank-you or an acknowledgement: nothing to load. */
export function isSmallTalk(text: string): boolean {
  const trimmed = text.trim().toLowerCase()
  if (!trimmed) {
    return true
  }
  const words = contentWordCount(trimmed)
  return words <= 6 && (SMALL_TALK_EN.test(trimmed) || SMALL_TALK_KO.test(trimmed))
}

/** A short question that asks for a fact, not for work. */
export function isShortQuestion(text: string): boolean {
  const trimmed = text.trim().toLowerCase()
  if (contentWordCount(trimmed) > 8) {
    return false
  }
  return trimmed.endsWith('?') || QUESTION_START_EN.test(trimmed) || QUESTION_END_KO.test(trimmed)
}

/** Skills the message calls by name (`/aster-x`, `$aster-x`, "the aster-x skill"). */
export function namedSkills(text: string): Set<string> {
  const named = new Set<string>()
  for (const match of text.matchAll(/(?:^|[\s/$`])(aster-[a-z0-9]+(?:-[a-z0-9]+)*)/g)) {
    named.add(match[1])
  }
  return named
}

// ---------------------------------------------------------------------------------------------
// Keyword stage

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const keywordCache = new Map<string, RegExp>()

/** ASCII keywords match whole words; Hangul and other scripts match as substrings. */
export function keywordMatches(text: string, keyword: string): boolean {
  const needle = keyword.trim().toLowerCase()
  if (needle.length < 2) {
    return false
  }
  if (!/^[\x20-\x7e]+$/.test(needle)) {
    return text.includes(needle.normalize('NFKC'))
  }
  let pattern = keywordCache.get(needle)
  if (!pattern) {
    pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(needle)}(?:$|[^a-z0-9])`)
    keywordCache.set(needle, pattern)
  }
  return pattern.test(text)
}

/** Phrase hits weigh by length: "related work" says more than "work". */
function keywordScore(entry: RoutingEntry, text: string): { score: number; hits: number } {
  let score = 0
  let hits = 0
  for (const keyword of [...(entry.triggers.prompt ?? []), ...(entry.triggers.ko ?? [])]) {
    if (keywordMatches(text, keyword)) {
      hits += 1
      score += 1 + Math.min(2, keyword.trim().split(/\s+/).length - 1) * 0.5
    }
  }
  return { score, hits }
}

// ---------------------------------------------------------------------------------------------
// Lexical index over the routing table, built once per table

const indexCache = new WeakMap<readonly RoutingEntry[], LexicalIndex>()

function words(text: string | undefined): string {
  return (text ?? '').replace(/[-_/#]+/g, ' ')
}

function lexicalIndexFor(routing: readonly RoutingEntry[]): LexicalIndex {
  const cached = indexCache.get(routing)
  if (cached) {
    return cached
  }
  const index = buildLexicalIndex(
    routing.map((entry) => ({
      id: routeKey(entry),
      fields: {
        name: words(`${entry.skill.replace(/^aster-/, '')} ${entry.reference ?? ''}`),
        triggers: [
          ...(entry.triggers.prompt ?? []),
          ...(entry.triggers.ko ?? []),
          ...(entry.triggers.kinds ?? [])
        ].join(' '),
        situation: [entry.summary, entry.when].filter(Boolean).join(' '),
        description: entry.hint
      },
      anchorFields: ['name', 'triggers', 'situation']
    }))
  )
  indexCache.set(routing, index)
  return index
}

// ---------------------------------------------------------------------------------------------
// Panels named in `aster-context` blocks re-rank; they never admit an entry on their own.

const PANEL_SKILLS: readonly [RegExp, string][] = [
  [/\bwriting\b|manuscript|원고/i, 'aster-writing'],
  [/\bfigures?\b|\bplots?\b|그림/i, 'aster-figures'],
  [/\bruns?\b|\bjobs?\b|\bgpu\b/i, 'aster-runs'],
  [/rebuttal|reviews?\b/i, 'aster-rebuttal'],
  [/library|literature|papers?\b/i, 'aster-literature'],
  [/experiments?\b|\bplan\b/i, 'aster-experiment-design'],
  [/analysis|results?\b/i, 'aster-analysis']
]

export function panelSkills(contexts: readonly string[]): Set<string> {
  const skills = new Set<string>()
  for (const context of contexts) {
    for (const [pattern, skill] of PANEL_SKILLS) {
      if (pattern.test(context)) {
        skills.add(skill)
      }
    }
  }
  return skills
}

const PANEL_BOOST = 2
/** A keyword winner leads by this much, or it shares the lead and only gets a pointer. */
const CLEAR_LEAD = 1

/**
 * The references and skills a message points at, best first. `text` is what the person typed
 * (aster-context blocks already removed); `contexts` are those blocks, used only to re-rank.
 */
export function routePrompt(
  routing: readonly RoutingEntry[],
  text: string,
  contexts: readonly string[] = []
): PromptRoute {
  const message = text.normalize('NFKC').toLowerCase()
  if (isSmallTalk(message)) {
    return { standDown: 'small_talk', candidates: [] }
  }
  const named = namedSkills(message)
  const shortQuestion = isShortQuestion(message)
  const byKey = new Map<
    string,
    { entry: RoutingEntry; keyword: number; lexical: number; stage: RouteStage; reason: string }
  >()
  for (const entry of routing) {
    const { score, hits } = keywordScore(entry, message)
    if (hits > 0) {
      byKey.set(routeKey(entry), {
        entry,
        keyword: score,
        lexical: 0,
        stage: 'keyword',
        reason: hits > 1 ? 'keyword_phrases' : 'keyword_phrase'
      })
    }
  }
  const entriesByKey = new Map(routing.map((entry) => [routeKey(entry), entry]))
  for (const hit of rankLexical(lexicalIndexFor(routing), message)) {
    const existing = byKey.get(hit.id)
    if (existing) {
      existing.lexical = hit.score
      continue
    }
    const entry = entriesByKey.get(hit.id)
    // Why: BM25 alone never speaks for a message that names a skill or only asks a fact.
    if (entry && isAdmitted(hit) && named.size === 0 && !shortQuestion) {
      byKey.set(hit.id, {
        entry,
        keyword: 0,
        lexical: hit.score,
        stage: 'bm25',
        reason: hit.anchors.length >= 2 ? 'bm25_anchors' : 'bm25_strong_anchor'
      })
    }
  }
  if (byKey.size === 0) {
    return { standDown: shortQuestion ? 'short_question' : 'no_match', candidates: [] }
  }
  const panels = panelSkills(contexts)
  const scored = [...byKey.entries()]
    // Why: a skill the message calls is loading already; only its references can add anything.
    .filter(([, item]) => !(named.has(item.entry.skill) && !item.entry.reference))
    .map(([key, item]) => ({
      key,
      ...item,
      score: item.keyword * 10 + item.lexical + (panels.has(item.entry.skill) ? PANEL_BOOST : 0)
    }))
    .sort((left, right) => right.score - left.score || left.key.localeCompare(right.key))
  const candidates: RouteCandidate[] = scored.map((item, index) => {
    const next = scored.find((other, at) => at !== index && other.key !== item.key)
    const margin = next ? item.score - next.score : item.score
    const tiedWithKeyword =
      index === 0 && next !== undefined && next.keyword > 0 && margin < CLEAR_LEAD
    const high = item.keyword > 0 && !shortQuestion && !tiedWithKeyword
    return {
      entry: item.entry,
      key: item.key,
      stage: item.stage,
      confidence: high ? 'high' : 'medium',
      reason: shortQuestion
        ? `${item.reason}+short_question`
        : tiedWithKeyword
          ? `${item.reason}+ambiguous`
          : item.reason,
      score: Math.round(item.score * 1000) / 1000,
      margin: Math.round(margin * 1000) / 1000
    }
  })
  return { standDown: null, candidates }
}

// ---------------------------------------------------------------------------------------------
// Action stage: what a tool call touched

export type ToolAction = {
  /** Absolute paths the call read or edited. */
  paths: readonly string[]
  /** The shell command line, for Bash or a Codex shell call. */
  command?: string
  /** Values of `--kind`, `--section` and similar flags in a harness command. */
  kinds: readonly string[]
  cwd?: string
}

const KIND_FLAG =
  /--(?:kind|section|figure-kind|plot-kind|type)(?:=|\s+)(["']?)([A-Za-z0-9_.:/-]+)\1/g
/** `figures kit examples <name>` and `figures kit templates <name>` name a kind by position. */
const KIT_NAME = /\bfigures\s+kit\s+(?:examples|templates)\s+(["']?)([A-Za-z0-9_.-]+)\1/g
const HARNESS_COMMAND = /(?:\baster\b|cli\.mjs)/

/**
 * The structured values a harness command names: `figures plot new --kind curves` gives curves,
 * `figures refs --kind diagram/pipeline` gives diagram/pipeline, diagram and pipeline, and
 * `figures kit examples unet-skips` gives unet-skips.
 */
export function commandKinds(command: string): string[] {
  if (!HARNESS_COMMAND.test(command)) {
    return []
  }
  const kinds = new Set<string>()
  for (const match of [...command.matchAll(KIND_FLAG), ...command.matchAll(KIT_NAME)]) {
    const value = match[2].toLowerCase()
    kinds.add(value)
    for (const part of value.split('/')) {
      if (part) {
        kinds.add(part)
      }
    }
  }
  return [...kinds]
}

const STAGE_RANK: Record<RouteStage, number> = { kind: 3, path: 2, command: 1, keyword: 0, bm25: 0 }

/** Entries whose action triggers the call hit, most specific first: kind, path, then command. */
export function routeAction(
  routing: readonly RoutingEntry[],
  action: ToolAction
): RouteCandidate[] {
  const found: RouteCandidate[] = []
  for (const entry of routing) {
    let stage: RouteStage | null = null
    let reason = ''
    const kinds = entry.triggers.kinds ?? []
    if (kinds.length > 0 && action.kinds.some((kind) => kinds.includes(kind))) {
      stage = 'kind'
      reason = 'kind_arg'
    } else if (
      action.paths.some((path) =>
        (entry.triggers.paths ?? []).some((glob) => matchesGlob(glob, path, action.cwd))
      )
    ) {
      stage = 'path'
      reason = 'path_glob'
    } else if (
      action.command !== undefined &&
      (entry.triggers.commands ?? []).some((pattern) =>
        compilePattern(pattern)?.test(action.command ?? '')
      )
    ) {
      stage = 'command'
      reason = 'command_regex'
    }
    if (stage) {
      const score = STAGE_RANK[stage] * 10 + (entry.reference ? 1 : 0)
      found.push({
        entry,
        key: routeKey(entry),
        stage,
        confidence: 'high',
        reason,
        score,
        margin: 0
      })
    }
  }
  found.sort((left, right) => right.score - left.score || left.key.localeCompare(right.key))
  return found.map((candidate, index) => ({
    ...candidate,
    margin: candidate.score - (found[index + 1]?.score ?? 0)
  }))
}
