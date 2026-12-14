// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import en from '@/i18n/locales/en.json'
import ko from '@/i18n/locales/ko.json'
import { CLAIM_STAGES, RUN_STAGES, STAGE_PROSE } from '../../../../shared/research-evidence-stages'
import type { ResearchClaimAudit } from '../../../../shared/research/research-harness-results'
import { EvidenceChip } from './EvidenceChip'
import { evidenceChipFacts } from './research-evidence-chip-text'
import { ResearchClaimsPanel } from './ResearchClaimsPanel'
import type { ResearchClaimsState } from './use-research-claims'
import { ResearchChatClaimCard } from './chat-cards/research-chat-card-claims'
import { ResearchChatProposalCard } from './chat-cards/research-chat-card-proposal'
import {
  TEST_CHAT,
  testExperiment,
  testProposal
} from './chat-cards/research-chat-card.test-support'
import { ResearchRunStatusLine } from './ResearchRunStatusLine'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

function claim(overrides: Partial<ResearchClaimAudit> = {}): ResearchClaimAudit {
  return {
    id: 'claim-1',
    text: 'Cand reaches 83.0% accuracy',
    status: 'mismatch',
    stage: 'linked',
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
    location: null,
    ...overrides
  }
}

function claimsState(claims: ResearchClaimAudit[]): ResearchClaimsState {
  return {
    available: true,
    checking: false,
    error: null,
    offline: false,
    scanError: null,
    scan: null,
    audit: {
      exists: true,
      summary: { total: claims.length, verified: 0, mismatch: 1, missingEvidence: 0, stale: 0 },
      claims
    },
    recheck: vi.fn()
  }
}

describe('evidence chip in English', () => {
  it('reads `Run · reported` with a state dot and a sentence on hover', () => {
    render(<EvidenceChip phase="Run" stage="reported" />)
    const chip = screen.getByRole('img')
    expect(chip).toHaveTextContent('Run · reported')
    expect(chip).toHaveAttribute('data-evidence-chip', 'reported')
    expect(chip).toHaveAttribute('title', expect.stringContaining(STAGE_PROSE.Run.reported))
  })

  it('draws every stage of both ladders, with the phase noun first', () => {
    for (const stage of RUN_STAGES) {
      expect(evidenceChipFacts('Run', stage)?.text).toBe(`Run · ${stage}`)
    }
    for (const stage of CLAIM_STAGES) {
      expect(evidenceChipFacts('Claim', stage)?.text).toBe(`Claim · ${stage}`)
    }
    expect(evidenceChipFacts('Plan', 'proposed')?.text).toBe('Plan · proposed')
  })

  it('fails closed: an unknown stage reads as the lowest, an unknown phase draws nothing', () => {
    expect(evidenceChipFacts('Run', 'done')?.text).toBe('Run · planned')
    expect(evidenceChipFacts('Claim', 'reported')?.text).toBe('Claim · proposed')
    expect(evidenceChipFacts('Deploying', 'reported')).toBeNull()
    const { container } = render(<EvidenceChip phase="Deploying" stage="reported" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('draws nothing when the harness sent no stage', () => {
    const { container } = render(<EvidenceChip phase="Run" stage={undefined} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('uses the existing tokens only: hollow, muted, green at the top, destructive, warning', () => {
    const dots = (stage: string, phase = 'Run'): string => {
      const { container, unmount } = render(<EvidenceChip phase={phase} stage={stage} />)
      const dot = container.querySelector('span[aria-hidden]')?.className ?? ''
      unmount()
      return dot
    }
    expect(dots('planned')).toContain('border')
    expect(dots('measured')).toContain('bg-muted-foreground')
    expect(dots('verified')).toContain('bg-status-success')
    expect(dots('failed')).toContain('bg-destructive')
    expect(dots('stale')).toContain('bg-status-warning')
    expect(dots('audited', 'Claim')).toContain('bg-status-success')
  })

  it('sits at the end of a Run status line, and is absent without a stage', () => {
    const { container, rerender } = render(
      <ResearchRunStatusLine
        facts={{ state: 'succeeded', durationMs: 60_000, stage: 'measured' }}
      />
    )
    expect(container).toHaveTextContent('Succeeded · 1mRun · measured')
    rerender(<ResearchRunStatusLine facts={{ state: 'succeeded', durationMs: 60_000 }} />)
    expect(container).not.toHaveTextContent('Run ·')
  })

  it('shows the claim stage in the claims panel', () => {
    render(
      <ResearchClaimsPanel
        claims={claimsState([claim()])}
        onOpenSource={vi.fn()}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByText('Claim · linked')).toBeInTheDocument()
  })

  it('shows it on the claim mismatch card and on a Run proposal card', () => {
    const card = {
      id: 'claim:claim-1',
      kind: 'claim' as const,
      at: Date.parse('2026-12-14T09:00:00.000Z'),
      data: { claim: claim() }
    }
    const { unmount } = render(
      <ResearchChatClaimCard card={card} chat={TEST_CHAT} decided={vi.fn()} />
    )
    expect(screen.getByText('Claim · linked')).toBeInTheDocument()
    unmount()
    render(
      <ResearchChatProposalCard
        card={{
          id: 'proposal:e:p-1',
          kind: 'proposal',
          at: Date.parse('2026-12-14T09:00:00.000Z'),
          data: { proposal: testProposal(), experiment: testExperiment() }
        }}
        chat={TEST_CHAT}
        decided={vi.fn()}
      />
    )
    expect(screen.getByText('Plan · proposed')).toBeInTheDocument()
  })
})

describe('evidence chip in Korean', () => {
  beforeEach(async () => {
    i18n.addResourceBundle('ko', 'translation', ko, true, true)
    await i18n.changeLanguage('ko')
  })

  it('has a Korean word and sentence for every stage and phase, and an English one to match', () => {
    const keys = (catalog: { research: { evidence: typeof en.research.evidence } }): string[] => [
      ...Object.keys(catalog.research.evidence.stage),
      ...Object.keys(catalog.research.evidence.prose),
      ...Object.keys(catalog.research.evidence.phase)
    ]
    expect(keys(ko).sort()).toEqual(keys(en).sort())
    for (const stage of [...RUN_STAGES, ...CLAIM_STAGES]) {
      const word = Object.entries(ko.research.evidence.stage).find(([key]) => key === stage)?.[1]
      expect(word, stage).toBeTruthy()
      expect(word).not.toBe(stage)
      expect(
        Object.entries(ko.research.evidence.prose).find(([key]) => key === stage)?.[1]
      ).toBeTruthy()
    }
  })

  it('reads `Run · 보고됨` and puts the Korean sentence on hover', () => {
    render(<EvidenceChip phase="Run" stage="reported" />)
    const chip = screen.getByRole('img')
    expect(chip).toHaveTextContent('Run · 보고됨')
    expect(chip.getAttribute('title')).toContain('Aster가 종료 코드를 직접 기록했고')
    expect(chip.getAttribute('title')).not.toMatch(/ended; Aster/u)
  })

  it('keeps the claim phase noun in English, as Run is, and translates every claim stage', () => {
    expect(evidenceChipFacts('Claim', 'proposed')?.text).toBe('Claim · 제안됨')
    expect(evidenceChipFacts('Claim', 'linked')?.text).toBe('Claim · 연결됨')
    expect(evidenceChipFacts('Claim', 'supported')?.text).toBe('Claim · 뒷받침됨')
    expect(evidenceChipFacts('Claim', 'audited')?.text).toBe('Claim · 감사됨')
    expect(evidenceChipFacts('Plan', 'proposed')?.text).toBe('계획 · 제안됨')
  })

  it('draws the Korean chip on the claim card, with only the claim noun left in English', () => {
    render(
      <ResearchChatClaimCard
        card={{
          id: 'claim:claim-1',
          kind: 'claim',
          at: Date.parse('2026-12-14T09:00:00.000Z'),
          data: { claim: claim() }
        }}
        chat={TEST_CHAT}
        decided={vi.fn()}
      />
    )
    expect(screen.getByText('Claim · 연결됨')).toBeInTheDocument()
    expect(screen.queryByText(/Claim · linked/u)).toBeNull()
  })
})
