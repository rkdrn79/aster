// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearNativeChatComposerDraftsForTests,
  readNativeChatComposerDraft,
  structuredAgentSessionDraftScopeKey
} from '@/components/native-chat/native-chat-composer-draft-store'
import type { ResearchHomeProject } from './research-home-projects'

vi.mock('./use-research-home-activity', () => ({
  useResearchHomeActivity: () =>
    new Map([['p', { experiments: 4, running: 1, stalled: 0, failed: 2, lastActivityAt: 0 }]])
}))
vi.mock('./research-records-store', () => ({
  useResearchRecords: (select: (state: { document: unknown }) => unknown) =>
    select({
      document: {
        experiments: [{ id: 'e1', workspaceId: 'wt-p', projectId: null, archived: false }],
        runs: [{ id: 'r1', experimentId: 'e1' }]
      }
    })
}))

import {
  ResearchHubEmptyState,
  fillResearchHubComposer,
  researchHubStarters
} from './ResearchHubEmptyState'
import { researchProjectInitials } from './ResearchProjectMonogram'

const PROJECT: ResearchHomeProject = {
  key: 'p',
  name: 'Denoising diffusion',
  badgeColor: null,
  projectGroupId: null,
  lastVisitedAt: 0,
  workspaces: [
    {
      id: 'wt-p',
      executionHostId: undefined,
      name: 'main',
      path: '/work/p',
      branch: 'main',
      isMain: true,
      isFolder: false,
      repoId: 'p',
      lastVisitedAt: 0
    }
  ]
}

afterEach(() => {
  cleanup()
  clearNativeChatComposerDraftsForTests()
})

describe('research hub starters', () => {
  it('offers the Runs only when there are some, and what needs the person only then', () => {
    expect(
      researchHubStarters({ runs: 0, experiments: 0, needsYou: 0 }).map((starter) => starter.id)
    ).toEqual(['plan', 'method'])
    expect(researchHubStarters({ runs: 0, experiments: 0, needsYou: 0 })[0].label).toBe(
      'Plan the first experiment'
    )
    const full = researchHubStarters({ runs: 3, experiments: 2, needsYou: 2 })
    expect(full.map((starter) => starter.id)).toEqual(['runs', 'plan', 'method', 'needs-you'])
    expect(full.at(-1)?.label).toBe('Review what needs you (2)')
  })

  it('puts a starter in the composer after what is typed, without sending it', () => {
    const scope = structuredAgentSessionDraftScopeKey('session-1')
    fillResearchHubComposer('session-1', 'Plan the next experiment.')
    expect(readNativeChatComposerDraft(scope).text).toBe('Plan the next experiment.')
    fillResearchHubComposer('session-1', 'Then draft it.')
    expect(readNativeChatComposerDraft(scope).text).toBe(
      'Plan the next experiment.\n\nThen draft it.'
    )
  })
})

describe('research hub empty state', () => {
  it('names the project and what it holds, and fills the composer from a starter', () => {
    const filled = vi.fn()
    render(<ResearchHubEmptyState project={PROJECT} sessionId="session-2" onFilled={filled} />)
    expect(screen.getByText('Denoising diffusion')).toBeTruthy()
    expect(screen.getByText('4 Experiments · 1 running · 2 need you')).toBeTruthy()
    const starters = screen.getAllByRole('button').map((button) => button.textContent)
    expect(starters).toEqual([
      'Summarize the latest Runs',
      'Plan the next experiment',
      'Draft the method section',
      'Review what needs you (2)'
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Draft the method section' }))
    expect(
      readNativeChatComposerDraft(structuredAgentSessionDraftScopeKey('session-2')).text
    ).toMatch(/^Draft the method section from this project/)
    expect(filled).toHaveBeenCalledOnce()
  })
})

describe('project initials', () => {
  it('takes the first letters of the first two words', () => {
    expect(researchProjectInitials('Denoising diffusion')).toBe('DD')
    expect(researchProjectInitials('protein-folding')).toBe('PF')
    expect(researchProjectInitials('atlas')).toBe('A')
    expect(researchProjectInitials('  ')).toBe('?')
  })
})
