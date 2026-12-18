// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ReactI18Next from 'react-i18next'
import type * as ResearchNavigation from '@/features/research/research-navigation'
import { i18n } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { encodePaletteIdentity } from '@/lib/palette-match/palette-ranking'
import { getDefaultSettings } from '../../../shared/constants'
import WorktreeJumpPalette from './WorktreeJumpPalette'
import { makeRecentTabState, makeRepo, makeWorktree } from './worktree-jump-palette-test-fixtures'

const research = vi.hoisted(() => ({
  enterResearchWorkspace: vi.fn(),
  openResearchProjectPage: vi.fn()
}))

vi.mock('@/features/research/research-navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof ResearchNavigation>()),
  enterResearchWorkspace: research.enterResearchWorkspace
}))
vi.mock('@/features/research/research-page-shortcuts', () => ({
  openResearchProjectFromStore: () => null,
  openResearchProjectPage: research.openResearchProjectPage
}))

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactI18Next>()
  return {
    ...actual,
    useTranslation: () => ({
      t: (_key: string, fallback?: string) => fallback ?? _key
    })
  }
})

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), message: vi.fn() }
}))
vi.mock('@/hooks/useSettingsNavigationMetadata', () => ({
  useSettingsNavigationMetadata: () => []
}))
vi.mock('@/components/sidebar/StatusIndicator', () => ({
  default: () => <span data-status-indicator="true" />
}))
vi.mock('@/components/repo/RepoBadgeLabel', () => ({
  RepoBadgeMark: () => <span data-repo-badge-mark="true" />
}))
vi.mock('@/components/cmd-j/palette-host-badge', () => ({
  getPaletteHostBadge: () => null
}))
vi.mock('@/components/ui/command', async () => {
  const React = await import('react')
  return {
    Command: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    CommandGroup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    CommandDialog: ({ children, open }: { children: React.ReactNode; open?: boolean }) =>
      open ? <div data-command-dialog="true">{children}</div> : null,
    CommandInput: ({
      value,
      onValueChange,
      placeholder
    }: {
      value?: string
      onValueChange?: (next: string) => void
      placeholder?: string
    }) => {
      setCommandQuery = onValueChange ?? null
      return (
        <input
          data-command-input="true"
          placeholder={placeholder}
          value={value}
          onChange={(event) => onValueChange?.(event.currentTarget.value)}
        />
      )
    },
    CommandList: React.forwardRef(function CommandList(
      { children }: { children: React.ReactNode },
      ref: React.ForwardedRef<HTMLDivElement>
    ) {
      return (
        <div ref={ref} data-command-list="true">
          {children}
        </div>
      )
    }),
    CommandEmpty: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    CommandItem: ({
      children,
      onSelect,
      value
    }: {
      children: React.ReactNode
      onSelect?: (value: string) => void
      value?: string
    }) => (
      <button data-command-item={value ?? ''} onClick={() => onSelect?.(value ?? '')} type="button">
        {children}
      </button>
    )
  }
})

const initialAppState = useAppStore.getInitialState()
let testRoot: Root
let testContainer: HTMLDivElement
let setCommandQuery: ((next: string) => void) | null = null

async function flushEffects(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

/** Two projects ("Repo 2" visited last), "Repo 1" open, with a recent chat and a terminal. */
async function renderPalette(researchUiEnabled: boolean): Promise<void> {
  const second = { ...makeRepo(), id: 'repo-2', displayName: 'Repo 2', path: '/repos/repo-2' }
  const recent = makeRecentTabState()
  const state: Partial<AppState> = {
    ...recent,
    settings: { ...getDefaultSettings('/tmp'), researchUiEnabled },
    activeModal: 'worktree-palette',
    activeView: 'research-hub',
    repos: [makeRepo(), second],
    worktreesByRepo: {
      ...recent.worktreesByRepo,
      'repo-2': [makeWorktree('wt-2', 'main', { repoId: 'repo-2', isMainWorktree: true })]
    },
    activeWorktreeId: 'wt-alpha',
    lastVisitedAtByWorktreeId: { 'wt-alpha': 10, 'wt-2': 20 }
  }
  useAppStore.setState(state)
  await act(async () => {
    testRoot.render(<WorktreeJumpPalette />)
  })
  await flushEffects()
}

function listText(): string {
  return testContainer.querySelector('[data-command-list]')?.textContent ?? ''
}

function itemNames(): string[] {
  return [...testContainer.querySelectorAll<HTMLElement>('[data-command-item]')].map(
    (node) => node.textContent ?? ''
  )
}

describe('WorktreeJumpPalette in the Research layout', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    setCommandQuery = null
    research.enterResearchWorkspace.mockClear()
    research.openResearchProjectPage.mockClear()
    useAppStore.setState(initialAppState, true)
    testContainer = document.createElement('div')
    document.body.appendChild(testContainer)
    testRoot = createRoot(testContainer)
  })

  afterEach(async () => {
    await act(async () => {
      testRoot.unmount()
    })
    document.body.replaceChildren()
    useAppStore.setState(initialAppState, true)
  })

  it('starts with the projects, then the open project’s pages, then recent chats', async () => {
    await renderPalette(true)
    const text = listText()
    const projects = text.indexOf('Projects')
    const pages = text.indexOf('This project')
    const recent = text.indexOf('Recent chats & terminals')
    expect(projects).toBeGreaterThanOrEqual(0)
    expect(pages).toBeGreaterThan(projects)
    expect(recent).toBeGreaterThan(pages)
    expect(text).not.toContain('Recent workspaces')
    const names = itemNames()
    expect(names[0]).toContain('Repo 2')
    expect(names[1]).toContain('Repo 1')
    expect(names[1]).toContain('Current')
    const pageTitles = names.slice(2, 8).map((name) => name.trim())
    expect(pageTitles).toEqual([
      'Chats',
      'Experiments',
      'Writing',
      'Figures',
      'Rebuttal',
      'Library'
    ])
    expect(names).not.toContain('Terminal')
  })

  it('opens a page of the open project as a hub panel, and another project on its own', async () => {
    await renderPalette(true)
    const rows = [...testContainer.querySelectorAll<HTMLButtonElement>('[data-command-item]')]
    const figures = rows.find((row) => row.textContent === 'Figures')
    await act(async () => figures?.click())
    expect(research.openResearchProjectPage).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Repo 1' }),
      'figures'
    )
    await renderPalette(true)
    const other = [
      ...testContainer.querySelectorAll<HTMLButtonElement>('[data-command-item]')
    ].find((row) => row.textContent?.includes('Repo 2'))
    await act(async () => other?.click())
    expect(research.enterResearchWorkspace).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'wt-2' })
    )
  })

  it('searches as before once something is typed, workspaces included', async () => {
    await renderPalette(true)
    await act(async () => setCommandQuery?.('main'))
    await flushEffects()
    const worktreeRows = [
      ...testContainer.querySelectorAll<HTMLElement>(
        `[data-command-item^="${encodePaletteIdentity(['worktree'])}"]`
      )
    ]
    expect(worktreeRows.length).toBeGreaterThan(0)
    expect(listText()).not.toContain('This project')
  })

  it('words its headings and notes in the language the app is in', async () => {
    i18n.addResourceBundle('ko', 'translation', ko, true, true)
    await i18n.changeLanguage('ko')
    try {
      await renderPalette(true)
      const text = listText()
      expect(text).toContain('프로젝트')
      expect(text).toContain('이 프로젝트')
      expect(itemNames()[1]).toContain('현재')
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('keeps recent workspaces and no research rows in the Code layout', async () => {
    await renderPalette(false)
    const text = listText()
    expect(text).toContain('Recent workspaces')
    expect(text).not.toContain('This project')
    expect(text).not.toContain('Projects')
  })
})
