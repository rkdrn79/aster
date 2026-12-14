// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import en from '@/i18n/locales/en.json'
import ko from '@/i18n/locales/ko.json'
import { RESEARCH_WINDOW_PAGES } from '../../../../shared/research-page-window'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/store', () => ({
  useAppStore: (select: (state: unknown) => unknown) =>
    select({ settings: { researchUiEnabled: true } })
}))
vi.mock('@/features/research/research-navigation', () => ({
  setResearchUiEnabled: vi.fn()
}))
vi.mock('@/lib/shortcut-platform', () => ({ getShortcutPlatform: () => 'linux' }))

import { SidebarLayoutSwitcher } from '@/components/sidebar/SidebarLayoutSwitcher'
import { ResearchWindowTopBar } from './ResearchWindowTopBar'
import { researchWindowPageLabel } from './research-window-page-labels'

function flatten(tree: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  if (tree && typeof tree === 'object') {
    for (const [key, value] of Object.entries(tree)) {
      const path = prefix ? `${prefix}.${key}` : key
      if (typeof value === 'string') {
        out[path] = value
      } else {
        Object.assign(out, flatten(value, path))
      }
    }
  }
  return out
}

beforeEach(async () => {
  i18n.addResourceBundle('ko', 'translation', ko, true, true)
  await i18n.changeLanguage('ko')
})

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

describe('research chrome in Korean', () => {
  it('keeps Research and Code in English in Korean, the label around them Korean', () => {
    render(<SidebarLayoutSwitcher />)
    // Why English: they name the two layouts, like the research nav nouns (Chats, Writing, ...).
    expect(screen.getByLabelText('레이아웃')).toBeTruthy()
    expect(screen.getByText('Research')).toBeTruthy()
    expect(screen.getByText('Code')).toBeTruthy()
    expect(screen.queryByText('연구')).toBeNull()
    expect(screen.queryByText('코드')).toBeNull()
  })

  it('keeps the project window page names in English, as the sidebar does', () => {
    expect(RESEARCH_WINDOW_PAGES.map((page) => researchWindowPageLabel(page))).toEqual([
      'Chats',
      'Experiments',
      'Writing',
      'Figures',
      'Rebuttal',
      'Library'
    ])
  })

  it('shows the project window top bar in Korean', () => {
    render(
      <ResearchWindowTopBar
        title="denoiser"
        currentPage="research-writing"
        onShowSection={vi.fn()}
        onOpenInMain={vi.fn()}
      />
    )
    expect(screen.getByRole('navigation', { name: '프로젝트 구역' })).toBeTruthy()
    expect(screen.getByText('Figures')).toBeTruthy()
    expect(screen.getByText('메인 창에서 열기')).toBeTruthy()
  })

  it('has a Korean string for every chrome key the English catalog has', () => {
    const chrome = /^(sidebar|tab\.bar|research\.(navigation|window|workbench|home|updates))\./
    const english = flatten(en)
    const korean = flatten(ko)
    const missing = Object.keys(english).filter((key) => chrome.test(key) && !(key in korean))
    expect(missing).toEqual([])
  })
})
