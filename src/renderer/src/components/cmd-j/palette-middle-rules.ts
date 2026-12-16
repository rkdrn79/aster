import type { PaletteResultQualityClass } from '@/lib/palette-match/match-quality'
import type { CmdJMiddleResult } from './palette-results'
import { cmdJPaletteTokenScore, normalizeCmdJPaletteQuery } from './palette-query-tokens'

/**
 * Ranking rules, best first. A name beats a listing: an action's own title and a Settings row's own
 * name come before the titles of the settings inside a pane, and those before a keyword a row only
 * lists. So typing a page's name never lands on a Settings row that merely mentions it.
 */
const RULE = {
  actionExact: 1,
  settingsExact: 2,
  verbThenSettingsTitle: 3,
  settingsContentExact: 4,
  actionTitlePrefix: 5,
  actionKeywordPrefix: 6,
  settingsPrefix: 7,
  settingsContentPrefix: 8,
  settingsKeywordExact: 9,
  settingsKeywordPrefix: 10,
  tokenScore: 11
} as const

export type RankedResult = {
  result: CmdJMiddleResult
  rule: number
  score: number
}

export function middleRuleQualityClass(rule: number): PaletteResultQualityClass {
  if (rule <= RULE.settingsContentExact) {
    return 'exact-intent'
  }
  if (rule <= RULE.settingsContentPrefix) {
    return 'visible-prefix'
  }
  // Why exact-evidence: a keyword the row only lists is supporting evidence, so it never leads an
  // entity (a chat, a project) whose own name already starts with what was typed.
  return rule === RULE.settingsKeywordExact ? 'exact-evidence' : 'partial-evidence'
}

function startsOrIsStartedBy(query: string, keyword: string): boolean {
  return keyword.startsWith(query) || query.startsWith(keyword)
}

/** Whether `query` is the whole title or only its start; a word later in the title is not a name. */
function titleMatch(title: string, query: string): 'exact' | 'start' | null {
  if (title === query) {
    return 'exact'
  }
  return title.startsWith(query) ? 'start' : null
}

/**
 * How the action's own title answers the query. Why also the query without its leading filler: the
 * person who types `open figures` or `go to writing` is naming the page, and `open` is not part
 * of the name. Why the title and not only `verbKeywords`: the keywords are extra words for finding
 * the row, so a title they leave out (`Figures` beside `figure`) must still count as its name.
 */
function actionTitleMatch(
  title: string,
  query: string,
  core: string | null
): ReturnType<typeof titleMatch> {
  const full = titleMatch(title, query)
  if (full === 'exact' || core === null) {
    return full
  }
  const stripped = titleMatch(title, core)
  if (stripped === 'exact') {
    return stripped
  }
  return full ?? stripped
}

export function rankingForCandidate(
  query: string,
  queryTokens: readonly string[],
  core: string | null,
  candidate: CmdJMiddleResult,
  actionVerbKeywords: readonly string[],
  settingsConfigKeywords: readonly string[]
): RankedResult | null {
  if (!query) {
    return null
  }

  // Why: the shortcut rules below only inspect the head and tail of the query, so coverage has
  // to gate all of them — otherwise "new terminal <junk> browser settings" still wins on rule 3.
  const values =
    candidate.kind === 'settings'
      ? [candidate.title, ...candidate.configKeywords]
      : [candidate.title, ...candidate.verbKeywords]
  const score = cmdJPaletteTokenScore(queryTokens, values)
  if (score === 0) {
    return null
  }
  const ranked = (rule: number): RankedResult => ({ result: candidate, rule, score })

  if (candidate.kind === 'action') {
    const title = actionTitleMatch(normalizeCmdJPaletteQuery(candidate.title), query, core)
    if (title === 'exact' || candidate.verbKeywords.some((keyword) => query === keyword)) {
      return ranked(RULE.actionExact)
    }
    if (title !== null) {
      return ranked(RULE.actionTitlePrefix)
    }
    if (
      candidate.verbKeywords.some((keyword) => startsOrIsStartedBy(query, keyword)) &&
      !settingsConfigKeywords.some((keyword) => query.endsWith(keyword))
    ) {
      return ranked(RULE.actionKeywordPrefix)
    }
    return ranked(RULE.tokenScore)
  }

  const { titleKeywords, contentKeywords, configKeywords } = candidate
  if (titleKeywords.some((keyword) => query === keyword)) {
    return ranked(RULE.settingsExact)
  }

  if (
    actionVerbKeywords.some((keyword) => query.startsWith(keyword)) &&
    [...titleKeywords, ...contentKeywords].some((keyword) => query.endsWith(keyword))
  ) {
    return ranked(RULE.verbThenSettingsTitle)
  }

  if (contentKeywords.some((keyword) => query === keyword)) {
    return ranked(RULE.settingsContentExact)
  }

  if (titleKeywords.some((keyword) => keyword.startsWith(query))) {
    return ranked(RULE.settingsPrefix)
  }

  if (contentKeywords.some((keyword) => keyword.startsWith(query))) {
    return ranked(RULE.settingsContentPrefix)
  }

  // Why these two read every keyword: the names above already took their hits, so what is left
  // can only be a keyword the row lists.
  if (configKeywords.some((keyword) => query === keyword)) {
    return ranked(RULE.settingsKeywordExact)
  }

  if (configKeywords.some((keyword) => keyword.startsWith(query))) {
    return ranked(RULE.settingsKeywordPrefix)
  }

  return ranked(RULE.tokenScore)
}

export function compareRanked(a: RankedResult, b: RankedResult): number {
  if (a.rule !== b.rule) {
    return a.rule - b.rule
  }
  if (a.rule === RULE.tokenScore && a.score !== b.score) {
    return b.score - a.score
  }
  if (a.result.kind !== b.result.kind) {
    return a.result.kind === 'settings' ? -1 : 1
  }
  if (a.result.order !== b.result.order) {
    return a.result.order - b.result.order
  }
  return a.result.id.localeCompare(b.result.id)
}
