// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n, translate } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'
import type { ResearchClaimAudit } from '../../../../shared/research/research-harness-results'
import type { ResearchProposal } from '../../../../shared/research/research-proposals'
import { researchPanelLabel } from './research-panel-kinds'
import {
  claimProblemText,
  claimStatusLabel,
  researchClaimsChipText
} from './research-claims-summary'
import { researchRelativeTime } from './research-relative-time'
import { ResearchFiguresFirstRun } from './ResearchFiguresFirstRun'
import { ResearchProposalRow } from './research-proposal-row'
import { ResearchChatPlacementCard } from './chat-cards/research-chat-card-placement'
import {
  TEST_CHAT,
  testExperiment,
  testPlacement,
  testProposal
} from './chat-cards/research-chat-card.test-support'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const proposal: ResearchProposal = {
  id: 'proposal-1',
  at: new Date().toISOString(),
  experiment: 'denoiser-baseline',
  title: 'Rerun Cand with seed 2',
  rationale: 'One seed is not enough to claim a gain.',
  command: 'run exec --seed 2',
  cwd: null,
  configChanges: { seed: 2 },
  findings: [],
  runs: [],
  agent: {
    provider: 'claude-code',
    sessionId: null,
    terminalHandle: null,
    paneKey: null,
    providerSessionId: null
  },
  state: 'pending',
  decision: null,
  launchedRun: null,
  needsCode: false,
  handoff: null
}

function mismatchedClaim(): ResearchClaimAudit {
  return {
    id: 'c1',
    text: 'Cand reaches 83.0% accuracy',
    status: 'mismatch',
    reasons: [],
    evidence: [
      {
        run: 'denoiser-baseline/cand',
        metric: 'acc',
        split: null,
        role: 'stated',
        status: 'mismatch',
        currentValue: 0.85,
        recordedValue: 0.83,
        formatted: null,
        format: null
      }
    ],
    manuscript: null,
    location: null
  }
}

beforeEach(async () => {
  i18n.addResourceBundle('ko', 'translation', ko, true, true)
  await i18n.changeLanguage('ko')
})

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

describe('hub reused page strings in Korean', () => {
  it('shows the proposal card body in Korean', () => {
    render(
      <ul>
        <ResearchProposalRow
          proposal={proposal}
          decisions={{
            busyId: null,
            errors: {},
            decide: vi.fn(),
            resend: vi.fn(),
            sendToExperimentChat: vi.fn(),
            handToWorkbench: vi.fn()
          }}
          runName={(reference) => reference}
          onImplement={vi.fn()}
        />
      </ul>
    )
    expect(screen.getByRole('button', { name: '승인' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '거절' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '명령 보기' })).toBeTruthy()
    expect(screen.getByText('Claude Code의 Run 제안 · 방금')).toBeTruthy()
    expect(screen.queryByText(/Approve|Reject|Show command|just now/)).toBeNull()
  })

  it('shows the run placement card in Korean', () => {
    const placement = testPlacement()
    render(
      <ResearchChatPlacementCard
        card={{
          id: 'placement:e:p-1',
          kind: 'placement',
          at: Date.parse('2026-12-14T09:00:00.000Z'),
          data: {
            proposal: { ...testProposal(), placement },
            experiment: testExperiment(),
            placement
          }
        }}
        chat={TEST_CHAT}
        decided={vi.fn()}
      />
    )
    expect(screen.getByText('Run 실행 서버')).toBeTruthy()
    expect(screen.getByRole('button', { name: '승인' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '거절' })).toBeTruthy()
    expect(screen.getByRole('list', { name: '서버 비교' })).toBeTruthy()
    expect(
      screen.queryByText(/Run placement|Approve|Decline|Servers compared|Needs your decision/)
    ).toBeNull()
  })

  it('says what is wrong with a claim in Korean, and in English for the agent', () => {
    const claim = mismatchedClaim()
    expect(claimProblemText(claim)).toBe('denoiser-baseline/cand의 현재 값: 0.85 (기록된 값: 0.83)')
    expect(claimProblemText(claim, false)).toBe('denoiser-baseline/cand now gives 0.85, not 0.83.')
    expect(claimStatusLabel('mismatch')).toBe('불일치')
    expect(
      researchClaimsChipText({ total: 1, verified: 0, mismatch: 1, missingEvidence: 0, stale: 0 })
    ).toBe('Claim 1개 · 불일치 1개')
  })

  it('says just now in Korean', () => {
    expect(researchRelativeTime(new Date().toISOString())).toBe('방금')
    expect(researchRelativeTime('not a date')).toBe('최근')
  })

  it('shows the Figures empty state and its example prompts in Korean', () => {
    render(<ResearchFiguresFirstRun onNew={vi.fn()} />)
    expect(screen.getByText('첫 그림 그리기')).toBeTruthy()
    expect(screen.getByText('또는 이렇게 설명해 보세요.')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: '새 그림' }).length).toBeGreaterThan(0)
    expect(screen.getByText(/데이터, 사전학습, 파인튜닝, 평가를/)).toBeTruthy()
    expect(screen.queryByText(/Draw your first figure|Or describe one/)).toBeNull()
  })

  it('keeps the place names in English, the same in the sidebar, hub and dock', () => {
    const sidebar = [
      translate('research.navigation.writing', 'Writing'),
      translate('research.navigation.figures', 'Figures'),
      translate('research.navigation.rebuttal', 'Rebuttal'),
      translate('research.navigation.library', 'Library')
    ]
    // Why English in Korean: the research nav nouns read as they did in 1.2.7; sentences around
    // them stay Korean.
    expect(sidebar).toEqual(['Writing', 'Figures', 'Rebuttal', 'Library'])
    expect([
      translate('research.hub.pageWriting', 'Writing'),
      translate('research.hub.pageFigures', 'Figures'),
      translate('research.hub.pageRebuttal', 'Rebuttal'),
      translate('research.hub.pageLibrary', 'Library')
    ]).toEqual(sidebar)
    expect(researchPanelLabel('manuscript')).toBe('Writing')
    expect(researchPanelLabel('figures')).toBe('Figures')
    expect(researchPanelLabel('library')).toBe('Library')
    expect(researchPanelLabel('terminal')).toBe('Terminal')
    expect(translate('research.navigation.terminal', 'Terminal')).toBe('Terminal')
    expect(translate('research.tree.chats', 'Chats')).toBe('Chats')
    expect(translate('research.home.overview', 'Home')).toBe('Home')
    // A button or a sentence stays Korean.
    expect(translate('research.hub.newChat', 'New chat')).toBe('새 대화')
    expect(translate('research.hub.starter.plan', 'Plan the next experiment')).toBe(
      '다음 실험 계획'
    )
  })
})
