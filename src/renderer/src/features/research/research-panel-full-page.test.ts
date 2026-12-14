import { describe, expect, it } from 'vitest'
import { ASTER_PANEL_KINDS } from '../../../../shared/aster-panel-link'
import { researchPanelFullPage } from './research-panel-full-page'

describe('the full page of a panel', () => {
  it('is a page the panel wraps, for every panel kind', () => {
    expect(
      Object.fromEntries(ASTER_PANEL_KINDS.map((kind) => [kind, researchPanelFullPage(kind)]))
    ).toEqual({
      manuscript: 'research-writing',
      figures: 'research-figures',
      runs: 'research-experiments',
      graph: 'research-experiments',
      experiment: 'research-runs',
      library: 'research-library',
      rebuttal: 'research-rebuttal',
      memory: 'research-hub',
      files: 'terminal',
      terminal: 'terminal'
    })
  })
})
