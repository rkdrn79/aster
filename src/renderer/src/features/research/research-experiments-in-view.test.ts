import { describe, expect, it, vi } from 'vitest'
import { isResearchExperimentsShown } from '../../../../shared/research/research-experiments-shown'
import type { ResearchPanelDockLayout } from './research-panel-dock-layout'

vi.mock('@/store', () => ({ useAppStore: () => null }))
vi.mock('./research-home-projects', () => ({ useResearchActiveProject: () => ({}) }))
vi.mock('./research-panel-dock-store', () => ({ useResearchPanelDock: () => false }))

import { researchPanelMenuKinds, researchWindowPagesShown } from './research-experiments-in-view'
import { researchDockShowsRuns, researchExperimentsInView } from './research-experiments-view-gate'

function dock(
  kind: 'runs' | 'experiment' | 'manuscript',
  collapsed = false
): ResearchPanelDockLayout {
  return {
    panels: {
      a: { id: 'a', kind, target: null, revision: 0 },
      b: { id: 'b', kind: 'runs', target: null, revision: 0 }
    },
    columns: [{ id: 'c', panelIds: ['a', 'b'], activeId: 'a', weight: 1 }],
    focusedColumnId: 'c',
    width: null,
    collapsed
  }
}

describe('Show Experiments', () => {
  it('is on unless saved settings turn it off', () => {
    expect(isResearchExperimentsShown(undefined)).toBe(true)
    expect(isResearchExperimentsShown({})).toBe(true)
    expect(isResearchExperimentsShown({ researchShowExperiments: true })).toBe(true)
    expect(isResearchExperimentsShown({ researchShowExperiments: false })).toBe(false)
  })

  it('takes Experiments and the notebook out of the + Panel menu and the window sections', () => {
    expect(researchPanelMenuKinds(true)).toContain('runs')
    expect(researchPanelMenuKinds(false)).not.toContain('runs')
    expect(researchPanelMenuKinds(false)).not.toContain('experiment')
    expect(researchPanelMenuKinds(false)).toContain('manuscript')
    expect(researchWindowPagesShown(false)).not.toContain('research-experiments')
    expect(researchWindowPagesShown(true)).toContain('research-experiments')
  })
})

describe('whether Experiments are in view', () => {
  const looking = { shown: true, windowVisible: true, panelOpen: false, listExpanded: true }

  it('needs the list unfolded or a Runs panel showing', () => {
    expect(researchExperimentsInView(looking)).toBe(true)
    expect(researchExperimentsInView({ ...looking, listExpanded: false })).toBe(false)
    expect(researchExperimentsInView({ ...looking, listExpanded: false, panelOpen: true })).toBe(
      true
    )
  })

  it('is never true in a hidden window or with the setting off', () => {
    expect(researchExperimentsInView({ ...looking, windowVisible: false })).toBe(false)
    expect(researchExperimentsInView({ ...looking, shown: false, panelOpen: true })).toBe(false)
  })

  it('counts only a shown Experiments or notebook tab in a dock that is not folded away', () => {
    expect(researchDockShowsRuns(dock('runs'))).toBe(true)
    expect(researchDockShowsRuns(dock('experiment'))).toBe(true)
    // A Runs tab behind another tab is paused, so it does not count.
    expect(researchDockShowsRuns(dock('manuscript'))).toBe(false)
    expect(researchDockShowsRuns(dock('runs', true))).toBe(false)
    expect(researchDockShowsRuns(undefined)).toBe(false)
  })
})
