import { describe, expect, it } from 'vitest'
import { splitAsterContext } from '../../../../shared/aster-context-block'
import {
  EMPTY_RESEARCH_PANEL_DOCK,
  openResearchPanelInLayout,
  type ResearchPanelDockLayout
} from './research-panel-dock-layout'
import {
  RESEARCH_PANEL_CONTEXT_LABEL,
  researchPanelContextBody,
  withResearchPanelContext
} from './research-panel-context'

function dock(): { layout: ResearchPanelDockLayout; ids: string[] } {
  let next = 0
  const createId = (prefix: string): string => `${prefix}-${++next}`
  const manuscript = openResearchPanelInLayout(
    EMPTY_RESEARCH_PANEL_DOCK,
    { kind: 'manuscript' },
    createId
  )
  const library = openResearchPanelInLayout(manuscript.layout, { kind: 'library' }, createId)
  const figures = openResearchPanelInLayout(library.layout, { kind: 'figures' }, createId, 'side')
  const ids = [manuscript.id, library.id, figures.id].filter((id): id is string => id !== null)
  return { layout: figures.layout, ids }
}

describe('researchPanelContextBody', () => {
  it('names what the person is viewing first, then the rest', () => {
    const { layout, ids } = dock()
    const body = researchPanelContextBody(layout, {
      [ids[2]]: 'figure "encoder"',
      [ids[1]]: 'paper "Attention is all you need"'
    })
    expect(body?.split('\n').slice(0, 3)).toEqual([
      'viewing: figure "encoder" (figures panel)',
      'also on screen: paper "Attention is all you need" (library panel)',
      'open in background tabs: manuscript panel'
    ])
    expect(body).toContain('context only')
  })

  it('says the panels are folded away when the dock is collapsed', () => {
    const { layout } = dock()
    const body = researchPanelContextBody({ ...layout, collapsed: true }, {})
    expect(body?.split('\n')[0]).toBe(
      'open but folded away, not on screen: figures panel; library panel; manuscript panel'
    )
  })

  it('says nothing with no panels open', () => {
    expect(researchPanelContextBody(EMPTY_RESEARCH_PANEL_DOCK, {})).toBeNull()
    expect(withResearchPanelContext('Fix the caption', EMPTY_RESEARCH_PANEL_DOCK, {})).toBe(
      'Fix the caption'
    )
  })

  it('attaches the panels as one aster-context block after the request', () => {
    const { layout } = dock()
    const message = splitAsterContext(withResearchPanelContext('Fix the caption', layout, {}))
    expect(message?.request).toBe('Fix the caption')
    expect(message?.contexts).toHaveLength(1)
    expect(message?.contexts[0].label).toBe(RESEARCH_PANEL_CONTEXT_LABEL)
    expect(message?.contexts[0].body).toMatch(/^viewing: figures panel/)
  })
})
