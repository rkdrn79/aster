import { translate } from '@/i18n/i18n'
import type { SettingsNavIcon, SettingsNavSection } from '@/lib/settings-navigation-types'
import type { CmdJQuickAction } from './quick-actions'
import { isClipboardTextByteLengthOverLimit } from '../../../../shared/clipboard-text'
import {
  isCmdJPaletteQueryOverTokenLimit,
  normalizeCmdJPaletteQuery,
  stripLeadingCmdJPaletteFiller,
  uniqueCmdJPaletteQueryTokens,
  uniqueNormalizedCmdJPaletteKeywords
} from './palette-query-tokens'
import {
  paletteResultQualityClassRank,
  type PaletteResultQualityClass
} from '@/lib/palette-match/match-quality'
import {
  compareRanked,
  middleRuleQualityClass,
  rankingForCandidate,
  type RankedResult
} from './palette-middle-rules'

export type CmdJSettingsResult = {
  id: string
  kind: 'settings'
  title: string
  description: string
  icon: SettingsNavIcon
  sectionId: string
  targetSectionId?: string
  order: number
  /** Every word that finds the row: the two lists below plus the keywords of the setting. */
  configKeywords: string[]
  /** The words that name the row itself: its title, its pane's name and aliases. */
  titleKeywords: string[]
  /** The titles of the settings inside a pane row: its table of contents, not its name. */
  contentKeywords: string[]
}

export type CmdJActionResult = CmdJQuickAction & {
  order: number
}

export type CmdJMiddleResult = CmdJSettingsResult | CmdJActionResult

/** Ranked row plus the cross-section class that decides which palette section leads. */
export type CmdJRankedMiddleResult = CmdJMiddleResult & {
  qualityClass: PaletteResultQualityClass
}

/** Strongest class in an already-ranked section, or null when the section is empty. */
export function bestCmdJPaletteSectionQualityClass(
  results: readonly { qualityClass: PaletteResultQualityClass }[]
): PaletteResultQualityClass | null {
  let best: PaletteResultQualityClass | null = null
  for (const { qualityClass } of results) {
    if (
      best === null ||
      paletteResultQualityClassRank(qualityClass) < paletteResultQualityClassRank(best)
    ) {
      best = qualityClass
    }
  }
  return best
}

const SETTINGS_ALIASES: Record<string, string[]> = {
  browser: ['browser settings'],
  terminal: ['terminal settings'],
  ssh: ['ssh'],
  shortcuts: ['keyboard shortcuts'],
  appearance: ['theme', 'themes'],
  agents: ['ai agents'],
  'quick-commands': ['quick commands', 'quick command'],
  repo: ['repository settings', 'project settings'],
  integrations: ['gitlab', 'github', 'linear'],
  notifications: ['notification settings'],
  mobile: ['phone'],
  voice: ['dictation'],
  'computer-use': ['computer use'],
  stats: ['usage'],
  privacy: ['telemetry']
}

export const CMD_J_PALETTE_QUERY_MAX_BYTES = 2 * 1024

export function isCmdJPaletteQueryTooLarge(
  query: string,
  maxBytes = CMD_J_PALETTE_QUERY_MAX_BYTES
): boolean {
  return isClipboardTextByteLengthOverLimit(query, maxBytes)
}

// Why not a module constant: translate() must run at call time, and the localized word is
// the same one the palette stamps on these rows — a zh user searching `设置` types the badge.
function settingsWord(): string {
  return translate('auto.components.WorktreeJumpPalette.settingsBadge', 'Settings').toLowerCase()
}

function paneNameParts(section: SettingsNavSection): string[] {
  const baseId = section.id.startsWith('repo-') ? 'repo' : section.id
  const idWords = baseId.replace(/-/g, ' ')
  const localized = settingsWord()
  // Why keep the English forms alongside the localized ones: section titles stay English in
  // some catalogs, and a user on a localized build still types `terminal settings` freely.
  const suffixed = [`${section.title} settings`, `${idWords} settings`]
  if (localized !== 'settings') {
    suffixed.push(`${section.title} ${localized}`, `${idWords} ${localized}`, localized)
  }
  return [
    section.id,
    baseId,
    idWords,
    section.title,
    ...suffixed,
    ...(SETTINGS_ALIASES[baseId] ?? [])
  ]
}

function targetEntryNameParts(entryTitle: string): string[] {
  const localized = settingsWord()
  const parts = [entryTitle, `${entryTitle} settings`]
  if (localized !== 'settings') {
    parts.push(`${entryTitle} ${localized}`)
  }
  return parts
}

export function buildCmdJSettingsResults(
  sections: readonly SettingsNavSection[]
): CmdJSettingsResult[] {
  return sections.flatMap((section, order) => {
    const paneNames = uniqueNormalizedCmdJPaletteKeywords(paneNameParts(section))
    const paneContents = uniqueNormalizedCmdJPaletteKeywords(
      section.searchEntries.filter((entry) => !entry.targetSectionId).map((entry) => entry.title)
    )
    const paneResult: CmdJSettingsResult = {
      id: `settings:${section.id}`,
      kind: 'settings',
      title: section.title,
      description: section.description,
      icon: section.icon,
      sectionId: section.id,
      order,
      configKeywords: uniqueNormalizedCmdJPaletteKeywords([...paneNames, ...paneContents]),
      titleKeywords: paneNames,
      contentKeywords: paneContents
    }
    const targetedResults = section.searchEntries
      .filter((entry) => entry.targetSectionId)
      .map((entry, entryIndex) => {
        const names = uniqueNormalizedCmdJPaletteKeywords(targetEntryNameParts(entry.title))
        return {
          id: `settings:${section.id}:${entry.targetSectionId}`,
          kind: 'settings' as const,
          title: entry.title,
          description: entry.description ?? section.description,
          icon: section.icon,
          sectionId: section.id,
          targetSectionId: entry.targetSectionId,
          order: order + (entryIndex + 1) / 100,
          // Why two lists: the entry's keywords (`figures` on Model by work) say what the setting
          // is about, not what it is called, so they find the row but never rank as its name.
          configKeywords: uniqueNormalizedCmdJPaletteKeywords([
            ...names,
            ...(entry.cmdJKeywords ?? entry.keywords ?? [])
          ]),
          titleKeywords: names,
          contentKeywords: []
        }
      })

    return [paneResult, ...targetedResults]
  })
}

export function buildCmdJActionResults(actions: readonly CmdJQuickAction[]): CmdJActionResult[] {
  // Why fold here, like the settings path above: the query is folded before ranking, so
  // a raw `Format Document` keyword can never satisfy the exact-intent rules and the
  // command sinks below any workspace that merely prefix-matches.
  return actions.map((action, order) => ({
    ...action,
    order,
    verbKeywords: uniqueNormalizedCmdJPaletteKeywords(action.verbKeywords)
  }))
}

export function rankCmdJMiddleResults({
  query,
  settingsResults,
  actionResults
}: {
  query: string
  settingsResults: readonly CmdJSettingsResult[]
  actionResults: readonly CmdJActionResult[]
}): CmdJRankedMiddleResult[] {
  if (isCmdJPaletteQueryTooLarge(query)) {
    return []
  }
  const normalizedQuery = normalizeCmdJPaletteQuery(query)
  if (normalizedQuery.length < 2 || isCmdJPaletteQueryOverTokenLimit(normalizedQuery)) {
    return []
  }
  const queryTokens = uniqueCmdJPaletteQueryTokens(normalizedQuery)
  const core = stripLeadingCmdJPaletteFiller(normalizedQuery)
  const settings = settingsResults
  const actions = actionResults
  const actionVerbKeywords = actions.flatMap((action) => action.verbKeywords)
  const settingsConfigKeywords = settings.flatMap((setting) => setting.configKeywords)

  return [...settings, ...actions]
    .map((candidate) =>
      rankingForCandidate(
        normalizedQuery,
        queryTokens,
        core,
        candidate,
        actionVerbKeywords,
        settingsConfigKeywords
      )
    )
    .filter((entry): entry is RankedResult => entry !== null)
    .sort(compareRanked)
    .map((entry) => ({ ...entry.result, qualityClass: middleRuleQualityClass(entry.rule) }))
}
