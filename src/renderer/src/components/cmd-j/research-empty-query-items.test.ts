import { describe, expect, it } from 'vitest'
import { Home } from 'lucide-react'
import { buildResearchEmptyQueryItems } from './research-empty-query-items'
import type { CmdJQuickAction } from './quick-actions'

function action(id: string, listKind?: CmdJQuickAction['listKind']): CmdJQuickAction {
  return {
    id,
    kind: 'action',
    title: id,
    description: '',
    icon: Home,
    verbKeywords: [],
    ...(listKind ? { listKind } : {}),
    isAvailable: () => ({ available: true }),
    run: async () => ({ status: 'ok' })
  }
}

describe('buildResearchEmptyQueryItems', () => {
  it('is null in the Code layout, which has no Research actions', () => {
    expect(buildResearchEmptyQueryItems([])).toBeNull()
  })

  it('splits projects from pages and leaves other actions to typed searches', () => {
    const items = buildResearchEmptyQueryItems([
      action('research:hub', 'research-page'),
      action('research:settings'),
      action('research:writing', 'research-page'),
      action('research:project:a', 'research-project')
    ])
    expect(items?.projects.map((item) => item.id)).toEqual(['quick-action:research:project:a'])
    expect(items?.pages.map((item) => item.id)).toEqual([
      'quick-action:research:hub',
      'quick-action:research:writing'
    ])
    expect(items?.pagesOf).toBe('project')
  })

  it('calls the pages the home screen’s when no project is open', () => {
    const items = buildResearchEmptyQueryItems([
      action('research:home', 'research-page'),
      action('research:project:a', 'research-project')
    ])
    expect(items?.pagesOf).toBe('home')
  })
})
