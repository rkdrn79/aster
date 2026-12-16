// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import en from '@/i18n/locales/en.json'
import ko from '@/i18n/locales/ko.json'
import type { ResearchMemoryRecord } from '../../../../../shared/research/research-memory'
import type {
  GraphNodeView,
  GraphView
} from '../../../../../research-harness/research-graph-state.mjs'
import { figureTurnKey, useFigureTurn } from '../research-figure-turn'
import { registerResearchChatCards } from './register-research-chat-cards'
import { researchChatHostRows } from './ResearchChatCardsProvider'
import { ResearchChatCardReceiptLine } from './research-chat-card-row'
import { renderResearchChatCard } from './research-chat-card-registry'
import { claimAskPrompt } from './research-chat-card-claims'
import { watchCheckPrompt } from './research-chat-card-watch'
import { mirrorReceiptText } from './research-chat-card-mirror'
import { placementReceiptText } from './research-chat-card-placement'
import { proposalReceiptText } from './research-chat-card-proposal'
import { testMirrorRequest } from './research-chat-card-mirror.test-support'
import { useResearchChatCardStore } from './research-chat-card-store'
import {
  RESEARCH_CHAT_CARD_KINDS,
  type ResearchChatCard,
  type ResearchChatCardKind,
  type ResearchChatCardRowItem
} from './research-chat-card-types'
import {
  AT,
  TEST_CHAT,
  TEST_FIGURE_TARGET,
  testClaim,
  testExperiment,
  testFigureEntry,
  testPaperChange,
  testPlacement,
  testProposal,
  testReplyProposal,
  testSkeleton,
  testWatch
} from './research-chat-card.test-support'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
const agent = vi.hoisted(() => ({ sendMessageToAgent: vi.fn() }))
vi.mock('@/lib/agent-message-send', () => ({ sendMessageToAgent: agent.sendMessageToAgent }))

const NOW = AT + 30_000
beforeEach(async () => {
  agent.sendMessageToAgent.mockReset()
  agent.sendMessageToAgent.mockResolvedValue({ status: 'sent' })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  Reflect.set(window, 'api', {
    researchProposals: { decide: vi.fn() },
    researchHarness: { writingSkeletonSet: vi.fn(), writingSkeletonConfirm: vi.fn() }
  })
  registerResearchChatCards()
  useFigureTurn.setState({
    figures: { [figureTurnKey(TEST_FIGURE_TARGET)]: testFigureEntry() },
    workingSessions: {}
  })
  i18n.addResourceBundle('ko', 'translation', ko, true, true)
  await i18n.changeLanguage('ko')
})

afterEach(async () => {
  cleanup()
  vi.useRealTimers()
  useResearchChatCardStore.setState({ chats: {} })
  await i18n.changeLanguage('en')
})

function memoryRecord(): ResearchMemoryRecord {
  return {
    id: 'mem-1',
    revision: 1,
    type: 'decision',
    summary: 'Use seeds 0-2 for every LoRA comparison',
    tags: [],
    scope: { kind: 'experiment', ref: 'lora-rank' },
    source: { kind: 'run', ref: 'lora-rank/seed-1' },
    retention: 'durable',
    state: 'pending',
    pinned: false,
    replaces: null,
    supersededBy: null,
    flags: ['run_not_verified'],
    createdAt: '2026-12-14T09:00:00.000Z',
    updatedAt: '2026-12-14T09:00:00.000Z',
    refreshedAt: null,
    decision: null,
    retired: null
  }
}

function graphNode(id: string, extra: Partial<GraphNodeView> = {}): GraphNodeView {
  return {
    id,
    label: null,
    kind: 'analysis',
    category: 'analysis',
    state: 'pending',
    human: false,
    gpu: 0,
    server: null,
    dependsOn: [],
    writeScope: [],
    origin: 'define',
    layer: 0,
    critical: false,
    stuckSeconds: null,
    attempts: 0,
    reason: null,
    startedAt: null,
    settledAt: null,
    workerSessionId: null,
    workerAgent: null,
    workerSessionIds: [],
    run: null,
    criteria: null,
    prompt: 'TASK: t',
    ...extra
  }
}

const GRAPH: GraphView = {
  schema: 'aster_graph/v1',
  id: 'ablate',
  name: 'Ablate',
  goal: '',
  state: 'running',
  verdict: 'unverified',
  verdictReasons: [],
  owner: 'chat-1',
  createdAt: '2026-12-14T10:00:00.000Z',
  updatedAt: '2026-12-14T11:00:00.000Z',
  cancelledAt: null,
  revision: 4,
  counts: { total: 2, done: 0, running: 0, waitingPerson: 1, ready: 0, failed: 1, cancelled: 0 },
  lint: [],
  repairsLeft: {},
  extendsLeft: 2,
  topology: { layers: [['gate'], ['big']], criticalPath: ['gate', 'big'], bottlenecks: [] },
  nodes: [
    graphNode('gate', { kind: 'run', human: true, state: 'waiting_person', attempts: 1 }),
    graphNode('big', { kind: 'run', dependsOn: ['gate'] })
  ]
}

const experiment = testExperiment()
const placement = testPlacement()
const mirror = testMirrorRequest()

/** One card of every kind, each with the data its kind carries, drawn at `AT`. */
const CARDS: Record<ResearchChatCardKind, ResearchChatCard> = {
  proposal: {
    id: 'proposal:e:p-1',
    kind: 'proposal',
    at: AT,
    data: {
      proposal: testProposal({
        runs: ['lora-r16/cand'],
        agent: {
          provider: 'claude-code',
          sessionId: null,
          terminalHandle: null,
          paneKey: null,
          providerSessionId: null
        }
      }),
      experiment
    }
  },
  placement: {
    id: 'placement:e:p-1',
    kind: 'placement',
    at: AT,
    data: { proposal: { ...testProposal(), placement }, experiment, placement }
  },
  mirror: {
    id: 'mirror:e:p-1',
    kind: 'mirror',
    at: AT,
    data: { proposal: testProposal({ mirror }), experiment, request: mirror }
  },
  claim: { id: 'claim:c3', kind: 'claim', at: AT, data: { claim: testClaim() } },
  unbacked: {
    id: 'unbacked:1',
    kind: 'unbacked',
    at: AT,
    data: {
      numbers: [
        { file: 'paper/main.tex', line: 12, text: '84.1', context: 'reaches 84.1 accuracy' },
        { file: 'paper/main.tex', line: 20, text: '12', context: 'in 12 hours' }
      ]
    }
  },
  figure: {
    id: 'figure:fig-main',
    kind: 'figure',
    at: AT,
    data: { target: TEST_FIGURE_TARGET, request: 'Make the arrows orthogonal', changes: 3 }
  },
  'rebuttal-reply': {
    id: 'rebuttal-reply:rp-1',
    kind: 'rebuttal-reply',
    at: AT,
    data: { proposal: testReplyProposal(), current: 'Our current reply.', slug: 'iclr' }
  },
  'rebuttal-change': {
    id: 'rebuttal-change:pc-1',
    kind: 'rebuttal-change',
    at: AT,
    data: { change: testPaperChange(), slug: 'iclr' }
  },
  skeleton: {
    id: 'skeleton:intro',
    kind: 'skeleton',
    at: AT,
    data: { skeleton: testSkeleton() }
  },
  memory: {
    id: 'memory:mem-1:1',
    kind: 'memory',
    at: AT,
    data: { record: memoryRecord(), replaced: null }
  },
  watch: {
    id: 'watch:w-abc123',
    kind: 'watch',
    at: AT,
    data: {
      watch: testWatch('failed'),
      firedAt: '2026-12-14T08:30:00.000Z',
      condition: 'failed',
      reason: null
    }
  },
  'watch-parked': {
    id: 'watch-parked:session-closed:15:2026-12-14T08:30:00.000Z',
    kind: 'watch-parked',
    at: AT,
    data: { owner: 'session-closed', ownerName: '메서드 섹션 작성', jobs: 15, runs: 0 }
  },
  graph: { id: 'graph:ablate:active', kind: 'graph', at: AT, data: { graph: GRAPH } },
  'graph-node': {
    id: 'graph-node:ablate:gate:1',
    kind: 'graph-node',
    at: AT,
    data: {
      graph: { id: 'ablate', name: 'Ablate' },
      node: GRAPH.nodes[0],
      next: ['big']
    }
  }
}

// The research nouns Korean keeps in English, and product names: nothing else may be English.
const ENGLISH_ALLOWED = new Set([
  'chats',
  'chat',
  'experiments',
  'experiment',
  'writing',
  'figures',
  'figure',
  'rebuttal',
  'library',
  'terminal',
  'home',
  'deadlines',
  'compute',
  'run',
  'runs',
  'claim',
  'claims',
  'workbench',
  'watch',
  'aster'
])

/** Every string a person can read on the card: text, button names, labels, titles, placeholders. */
function readableStrings(root: HTMLElement): string[] {
  const out: string[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // A command or code is data, not a sentence.
    if (node.parentElement?.closest('pre, code')) {
      continue
    }
    const text = node.textContent?.trim()
    if (text) {
      out.push(text)
    }
  }
  for (const element of root.querySelectorAll('[aria-label], [title], [placeholder]')) {
    for (const name of ['aria-label', 'title', 'placeholder']) {
      const value = element.getAttribute(name)
      if (value) {
        out.push(value)
      }
    }
  }
  return out
}

// Words a fixture holds as a state or a kind, which the card must put in Korean rather than show.
const STATE_WORDS = new Set([
  'pending',
  'proposed',
  'draft',
  'confirmed',
  'failed',
  'mismatch',
  'running',
  'done',
  'approved',
  'rejected',
  'deferred',
  'decision',
  'verified',
  'unverified',
  'stale',
  'durable',
  'replace',
  'passage'
])

/** The words the fixture itself carries (titles, names, metrics, paths): data shown as it is. */
function dataWords(card: ResearchChatCard): Set<string> {
  const words = JSON.stringify(card.data).match(/[A-Za-z]{3,}/g) ?? []
  return new Set(words.map((word) => word.toLowerCase()).filter((word) => !STATE_WORDS.has(word)))
}

/** The English words in `text`, once identifiers, the fixture's data and the allowed nouns go. */
function englishWords(text: string, data: ReadonlySet<string>): string[] {
  // `lora-r16/seed-42`, `paper/main.tex`, `0.85`: a token with a digit, slash or dash is an id.
  const rest = text.replace(/\S*[\d/_.:@-]\S*/g, ' ')
  return (rest.match(/[A-Za-z][A-Za-z'’]{2,}/g) ?? []).filter(
    (word) =>
      // An all-capitals token is a unit or an acronym (GPU, SLURM), not a word.
      word !== word.toUpperCase() &&
      !ENGLISH_ALLOWED.has(word.toLowerCase()) &&
      !data.has(word.toLowerCase())
  )
}

/** What is still English on the drawn card, as `shown text <- the words`. */
function englishLeaks(root: HTMLElement, card: ResearchChatCard): string[] {
  const data = dataWords(card)
  const leaks: string[] = []
  for (const text of readableStrings(root)) {
    const words = englishWords(text, data)
    if (words.length > 0) {
      leaks.push(`${text}  <- ${words.join(', ')}`)
    }
  }
  return leaks
}

function rowOf(card: ResearchChatCard): ResearchChatCardRowItem {
  return { id: card.id, at: card.at, kind: 'card', card }
}

describe('every chat card kind in Korean', () => {
  it('has a card for each kind the registry draws', () => {
    expect(Object.keys(CARDS).toSorted()).toEqual([...RESEARCH_CHAT_CARD_KINDS].toSorted())
  })

  it.each(RESEARCH_CHAT_CARD_KINDS)('draws a %s card with no English left over', (kind) => {
    const card = CARDS[kind]
    const [row] = researchChatHostRows([rowOf(card)], TEST_CHAT)
    const { container } = render(<>{row.node}</>)
    expect(container.querySelector('[data-research-chat-card]')).not.toBeNull()
    expect(englishLeaks(container, card)).toEqual([])
    // Every button reads Korean, bar the nouns Korean keeps.
    const buttons = screen.queryAllByRole('button')
    for (const button of buttons) {
      const name = button.textContent ?? ''
      expect(englishWords(name, dataWords(card)), `button “${name}”`).toEqual([])
    }
    // Every kind but the graph's own summary asks something of the person, so it has a button.
    expect(buttons.length).toBeGreaterThan(0)
  })

  it('would see English left on a card drawn in English', async () => {
    await i18n.changeLanguage('en')
    const { container } = render(<>{renderResearchChatCard(CARDS.proposal, TEST_CHAT, vi.fn())}</>)
    expect(englishLeaks(container, CARDS.proposal).join('\n')).toMatch(/Approve[\s\S]*Reject/)
  })

  it('says when each card came in Korean', () => {
    const { container } = render(
      <>{researchChatHostRows([rowOf(CARDS.claim)], TEST_CHAT)[0].node}</>
    )
    expect(container).toHaveTextContent('방금')
  })

  it('draws a decided card’s receipt line in Korean', () => {
    const { container } = render(
      <ResearchChatCardReceiptLine
        receipt={{
          id: 'proposal:e:p-1',
          kind: 'proposal',
          at: AT,
          decidedAt: NOW - 3 * 60_000,
          text: '승인했습니다: “Rerun with seed 2”'
        }}
      />
    )
    expect(container).toHaveTextContent('3분 전')
    expect(container).not.toHaveTextContent(/ago|just now/)
  })
})

/** A catalog's strings by their dotted key. */
function flatten(tree: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  if (tree && typeof tree === 'object') {
    for (const [key, value] of Object.entries(tree)) {
      if (typeof value === 'string') {
        out[`${prefix}${key}`] = value
      } else {
        Object.assign(out, flatten(value, `${prefix}${key}.`))
      }
    }
  }
  return out
}

const KIND_TITLES: Record<ResearchChatCardKind, string> = {
  proposal: 'Run 제안',
  placement: 'Run 실행 서버',
  mirror: '미러 등록',
  claim: 'Claim 불일치',
  unbacked: 'Claim이 없는 숫자',
  figure: 'Figure 변경',
  'rebuttal-reply': 'Rebuttal 답변',
  'rebuttal-change': 'Rebuttal 논문 변경',
  skeleton: 'Writing 스켈레톤',
  memory: '기억할까요?',
  watch: 'Watch가 에이전트를 깨우지 못했습니다',
  'watch-parked': '닫힌 채팅의 결과',
  graph: '연구 그래프',
  'graph-node': '그래프 결정'
}

describe('what the cards say in Korean', () => {
  it.each(RESEARCH_CHAT_CARD_KINDS)('titles a %s card, keeping the nav noun in English', (kind) => {
    const { container } = render(<>{renderResearchChatCard(CARDS[kind], TEST_CHAT, vi.fn())}</>)
    expect(container.querySelector('[data-research-chat-card] > p > span')).toHaveTextContent(
      KIND_TITLES[kind]
    )
  })

  it('draws the proposal card of the screenshot: buttons, who proposed it, from which Run', () => {
    const { container } = render(<>{renderResearchChatCard(CARDS.proposal, TEST_CHAT, vi.fn())}</>)
    expect(screen.getByRole('button', { name: '승인' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '거절' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '명령 보기' })).toBeInTheDocument()
    expect(container).toHaveTextContent('Claude Code의 Run 제안 · 방금')
    expect(container).toHaveTextContent('lora-r16/cand 기준')
    expect(container).toHaveTextContent('계획 · 제안됨')
    expect(container).not.toHaveTextContent(
      /Approve|Reject|Show command|just now|proposed|from lora|Plan/
    )
  })

  it('draws the claim card of the screenshot: buttons, the sentence about the numbers, time', () => {
    const { container } = render(<>{renderResearchChatCard(CARDS.claim, TEST_CHAT, vi.fn())}</>)
    expect(screen.getByRole('button', { name: '에이전트에게 요청' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '텍스트를 84.1%(으)로 수정' })).toBeInTheDocument()
    expect(container).toHaveTextContent('lora-r16/seed-42의 현재 값: 0.841 (기록된 값: 0.83)')
    expect(container).toHaveTextContent('방금')
    expect(container).not.toHaveTextContent(/Ask the agent|Update text|now gives|just now/)
  })

  it('says the Run, placement and mirror receipts in Korean', () => {
    const proposal = testProposal({ title: 'Rerun with seed 2' })
    expect(proposalReceiptText(proposal)).toBe('승인했습니다: “Rerun with seed 2”')
    expect(proposalReceiptText(testProposal({ state: 'rejected' }))).toBe(
      '거절했습니다: “Rerun with seed 2”'
    )
    expect(placementReceiptText(proposal, 'Beta')).toBe(
      'Beta에서 “Rerun with seed 2” 실행을 승인했습니다'
    )
    expect(mirrorReceiptText(proposal, mirror)).toBe('“lora”의 미러를 Beta에 등록했습니다')
  })

  it('collapses a decided card to a Korean receipt', async () => {
    const decided = vi.fn()
    const draw = (kind: ResearchChatCardKind, button: string): void => {
      cleanup()
      render(<>{renderResearchChatCard(CARDS[kind], TEST_CHAT, decided)}</>)
      fireEvent.click(screen.getByRole('button', { name: button }))
    }
    draw('claim', '에이전트에게 요청')
    draw('unbacked', '나중에')
    draw('unbacked', '에이전트에게 근거 연결 요청')
    draw('watch', '닫기')
    draw('watch', '에이전트에게 확인 요청')
    draw('watch-parked', '닫기')
    draw('graph', '닫기')
    draw('figure', '유지')
    draw('skeleton', '숨기기')
    await waitFor(() => expect(decided).toHaveBeenCalledTimes(9))
    const receipts = decided.mock.calls.map(([text]) => String(text))
    // Cards that send to the agent first settle a moment later than those that only fold.
    expect(receipts).toHaveLength(9)
    expect(receipts).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^에이전트에게 claim 수정을 요청했습니다: /),
        '논문 속 숫자 2개를 claim 없이 두었습니다',
        '에이전트에게 논문 속 숫자 2개의 근거 연결을 요청했습니다',
        'lora-r16/seed-42의 누락된 깨우기를 닫았습니다',
        '에이전트에게 lora-r16/seed-42 확인을 요청했습니다',
        '닫은 채팅의 결과 알림을 닫았어요',
        expect.stringMatching(/^그래프 Ablate: /),
        'fig-main에 대한 에이전트의 변경을 유지했습니다',
        '스켈레톤을 잠시 숨겼습니다: 서론 스켈레톤'
      ])
    )
    for (const receipt of receipts) {
      // The claim's own sentence and the names are data, quoted as they are.
      const names = new Set(['ablate', 'lora', 'rank', 'reaches', 'accuracy'])
      expect(englishWords(receipt, names)).toEqual([])
    }
  })

  it('keeps what the agent is sent in English', async () => {
    render(<>{renderResearchChatCard(CARDS.claim, TEST_CHAT, vi.fn())}</>)
    fireEvent.click(screen.getByRole('button', { name: '에이전트에게 요청' }))
    await waitFor(() => expect(agent.sendMessageToAgent).toHaveBeenCalled())
    const prompt = String(agent.sendMessageToAgent.mock.calls[0][0].prompt)
    expect(prompt).toBe(claimAskPrompt(testClaim()))
    expect(prompt).toMatch(/^A claim in the paper \(paper\/main.tex, line 12\) no longer agrees/)
    expect(prompt).toContain('now gives 0.841, not 0.83.')
    expect(watchCheckPrompt('lora-r16/seed-42', 'w-abc123', ['failed'])).toMatch(
      /^Aster could not wake you for watch w-abc123/
    )
  })

  it('draws every chat card string in Korean, apart from the nouns Korean keeps', () => {
    const families =
      /^(research\.(chatCards|proposalRow|claims|relativeTime|evidence|chatPane|chatBranches|rebuttal|writing|watchCondition|hub)|sidebar\.layoutSwitcher)\./
    const english = flatten(en)
    const korean = flatten(ko)
    const keys = Object.keys(english).filter((key) => families.test(key))
    expect(keys.length).toBeGreaterThan(100)
    expect(keys.filter((key) => !(key in korean))).toEqual([])
    // A Korean string that is the English one is a string nobody translated, unless it is only
    // the nouns Korean keeps ("Run", "Claims"), placeholders and symbols. The layout switch keeps
    // "Research" and "Code"; the chrome test pins it.
    const copied = keys.filter((key) => {
      if (korean[key] !== english[key] || key.startsWith('sidebar.layoutSwitcher.')) {
        return false
      }
      const rest = english[key].replace(/\{\{[^}]+\}\}/g, ' ')
      return englishWords(rest, new Set()).length > 0
    })
    expect(copied).toEqual([])
  })
})

describe('a language switch with the cards on screen', () => {
  it('turns drawn cards Korean without remounting them', async () => {
    await i18n.changeLanguage('en')
    const rows = researchChatHostRows(
      [rowOf(CARDS.proposal), rowOf(CARDS.claim), rowOf(CARDS.placement)],
      TEST_CHAT
    )
    // The nodes are made once, as the provider memoises them, and only the language changes.
    const view = render(
      <>
        {rows.map((row) => (
          <div key={row.id}>{row.node}</div>
        ))}
      </>
    )
    expect(screen.getByText('Run proposal')).toBeInTheDocument()
    expect(screen.getByText('Claim mismatch')).toBeInTheDocument()
    await act(async () => {
      await i18n.changeLanguage('ko')
    })
    expect(screen.getByText('Run 제안')).toBeInTheDocument()
    expect(screen.getByText('Claim 불일치')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '에이전트에게 요청' })).toBeInTheDocument()
    expect(view.container).not.toHaveTextContent(
      /Approve|Reject|Decline|Ask the agent|Run proposal/
    )
    // And back, so a switch either way is followed.
    await act(async () => {
      await i18n.changeLanguage('en')
    })
    expect(screen.getByText('Run proposal')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Approve' }).length).toBeGreaterThan(0)
  })
})
