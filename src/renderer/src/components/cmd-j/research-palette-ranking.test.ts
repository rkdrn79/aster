// Ranks the real Research palette rows (pages, panels, projects, Experiments, Settings) with the real
// Settings navigation, so a keyword added to a Settings row anywhere shows up here as a failure.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/store', () => ({
  useAppStore: Object.assign(() => undefined, { getState: () => ({}) })
}))
vi.mock('@/lib/resolved-worktree-execution-host', () => ({
  getResolvedExecutionHostIdForWorktree: () => 'local'
}))
vi.mock('@/features/research/research-navigation', () => ({
  enterResearchWorkspace: vi.fn(),
  openResearchHome: vi.fn(),
  openResearchView: vi.fn(),
  selectResearchInsideProject: () => true
}))
vi.mock('@/features/research/research-home-projects', () => ({
  useResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: null, workspace: null })
}))
vi.mock('@/features/research/research-page-shortcuts', () => ({
  openResearchFolderPage: vi.fn(),
  openResearchProjectFromStore: vi.fn(),
  openResearchProjectPage: vi.fn()
}))
vi.mock('@/features/research/research-sidebar-open', () => ({
  openResearchExperiment: vi.fn(),
  openResearchProjectPanel: vi.fn()
}))
vi.mock('@/features/research/research-panel-dock-store', () => ({
  openResearchPanel: vi.fn(),
  useResearchPanelDockLayout: vi.fn()
}))
vi.mock('@/features/research/research-panel-dock-collapse', () => ({
  toggleResearchPanelDock: vi.fn()
}))
vi.mock('@/features/research/research-records-store', () => ({ useResearchRecords: () => null }))
vi.mock('@/features/research/research-terminal-launch', () => ({
  createResearchShellTerminal: vi.fn()
}))
vi.mock('@/features/research/research-agent-dialogs', () => ({ openResearchAgentDialog: vi.fn() }))

import { i18n } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'
import { buildSettingsNavigationMetadata } from '@/hooks/useSettingsNavigationMetadata'
import type { ResearchHomeProject } from '@/features/research/research-home-projects'
import {
  NO_PALETTE_QUALITY_RANK,
  paletteQualityRank,
  shouldIntentSectionLeadPaletteSections
} from '@/lib/cmd-j-section-leadership'
import {
  bestCmdJPaletteSectionQualityClass,
  buildCmdJActionResults,
  buildCmdJSettingsResults,
  rankCmdJMiddleResults
} from './palette-results'
import { buildResearchAgentQuickActions } from './research-agent-quick-actions'
import { buildResearchQuickActions } from './research-quick-actions'
import { getCmdJQuickActions } from './quick-actions'

function project(key: string, name: string): ResearchHomeProject {
  return {
    key,
    name,
    badgeColor: null,
    projectGroupId: null,
    lastVisitedAt: 0,
    workspaces: [
      {
        id: `wt-${key}`,
        executionHostId: undefined,
        name,
        path: `/work/${key}`,
        branch: 'main',
        isMain: true,
        isFolder: false,
        repoId: key,
        lastVisitedAt: 0
      }
    ]
  }
}

const ATLAS = project('atlas', 'Atlas')
const WRITING_CLUB = project('club', 'Writing club')

// What the hook hands the ranker in the Research layout: the research rows, the agent rows, and the
// built-in actions that are not the Code layout's tab actions.
function rank(query: string) {
  const research = buildResearchQuickActions({
    projects: [ATLAS, WRITING_CLUB],
    experiments: [{ id: 'e1', name: 'baseline', workspaceId: 'wt-atlas' }],
    insideProject: true,
    activeProject: ATLAS
  })
  const codeTabActions = new Set(['new-terminal-tab', 'new-browser-tab', 'new-markdown-file'])
  return rankCmdJMiddleResults({
    query,
    settingsResults: buildCmdJSettingsResults(
      buildSettingsNavigationMetadata({
        isMac: true,
        isWindows: false,
        isWebClient: false,
        repos: [],
        researchLayout: true
      })
    ),
    actionResults: buildCmdJActionResults([
      ...research,
      ...buildResearchAgentQuickActions('wt-atlas'),
      ...getCmdJQuickActions().filter((entry) => !codeTabActions.has(entry.id))
    ])
  })
}

const ids = (query: string): string[] => rank(query).map((row) => row.id)

const MODEL_BY_WORK = 'settings:research:research-model-by-work'

describe.each([['en'], ['ko']])('Cmd+J ranks a name above a keyword (%s)', (language) => {
  beforeEach(async () => {
    if (language === 'ko') {
      i18n.addResourceBundle('ko', 'translation', ko, true, true)
      await i18n.changeLanguage('ko')
    }
  })
  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it.each([
    ['Figures', 'research:figures'],
    ['figures', 'research:figures'],
    ['fig', 'research:figures'],
    ['writing', 'research:writing'],
    ['writ', 'research:writing'],
    ['experiments', 'research:experiments'],
    ['exp', 'research:experiments'],
    ['rebuttal', 'research:rebuttal'],
    ['rebut', 'research:rebuttal'],
    ['library', 'research:library'],
    ['lib', 'research:library'],
    ['terminal', 'research:terminal'],
    ['chats', 'research:hub'],
    ['chat', 'research:hub'],
    ['graph', 'research:graph'],
    ['project memory', 'research:memory'],
    ['proj mem', 'research:memory'],
    ['atlas', 'research:project:atlas'],
    ['atl', 'research:project:atlas']
  ])('puts %s on its own page first, ahead of any Settings row', (query, expected) => {
    expect(ids(query)[0]).toBe(expected)
  })

  it('keeps the page first when it is asked for politely', () => {
    expect(ids('open figures')[0]).toBe('research:figures')
    expect(ids('go to writing')[0]).toBe('research:writing')
    expect(ids('show library')[0]).toBe('research:library')
  })

  it('lists a project that starts with the word before a Settings row that only mentions it', () => {
    const typed = ids('writing')
    expect(typed.slice(0, 2)).toEqual(['research:writing', 'research:project:club'])
    expect(typed.indexOf('research:project:club')).toBeLessThan(typed.indexOf(MODEL_BY_WORK))
  })

  it('still finds the Settings row that only lists the word, below the page it names', () => {
    for (const [query, page, row] of [
      ['figures', 'research:figures', MODEL_BY_WORK],
      ['writing', 'research:writing', MODEL_BY_WORK],
      ['rebuttal', 'research:rebuttal', MODEL_BY_WORK],
      ['library', 'research:library', 'settings:research:research-reading-language']
    ]) {
      const typed = ids(query)
      expect(typed).toContain(row)
      expect(typed.indexOf(page)).toBeLessThan(typed.indexOf(row))
    }
  })

  it.each([
    ['fallback', MODEL_BY_WORK],
    ['effort', MODEL_BY_WORK],
    ['subagent', MODEL_BY_WORK],
    ['aoe', 'settings:research:research-deadline-zone'],
    ['timezone', 'settings:research:research-deadline-zone'],
    ['arxiv', 'settings:research:research-chat-papers']
  ])('finds a Settings row by a word only it lists: %s', (query, expected) => {
    expect(ids(query)).toContain(expected)
  })

  it('finds a Settings row by its own title first', () => {
    const title = language === 'ko' ? '작업별 모델' : 'Model by work'
    expect(ids(title)[0]).toBe(MODEL_BY_WORK)
  })

  it('puts the Terminal pane of Settings above a pane that only lists a Terminal entry', () => {
    const typed = ids('terminal')
    expect(typed.indexOf('settings:terminal')).toBeGreaterThanOrEqual(0)
    const appearance = typed.indexOf('settings:appearance')
    expect(typed.indexOf('settings:terminal')).toBeLessThan(
      appearance === -1 ? Infinity : appearance
    )
  })

  it('classes a keyword-only Settings hit below a name, so an entity that starts with the word leads', () => {
    const rows = rank('figures')
    const settingsBest = bestCmdJPaletteSectionQualityClass(
      rows.filter((row) => row.kind === 'settings')
    )
    const allBest = bestCmdJPaletteSectionQualityClass(rows)
    expect(settingsBest).toBe('exact-evidence')
    expect(allBest).toBe('exact-intent')

    // A chat or workspace whose own name starts with "figures" is a visible-prefix entity.
    const leads = (best: typeof settingsBest): boolean =>
      shouldIntentSectionLeadPaletteSections({
        bestEntityQualityRank: paletteQualityRank('visible-prefix'),
        bestIntentQualityRank: best ? paletteQualityRank(best) : NO_PALETTE_QUALITY_RANK
      })
    expect(leads(settingsBest)).toBe(false)
    expect(leads(allBest)).toBe(true)
  })
})
