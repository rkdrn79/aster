import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'

// Closing a chat that waits on jobs says so, after the close, without ever holding it up.

type ToastOptions = { id?: string; description?: string; action: { onClick: () => void } }

const mocks = vi.hoisted(() => ({
  toast: Object.assign(vi.fn<(message: string, options: ToastOptions) => void>(), {
    dismiss: vi.fn()
  }),
  count: vi.fn<(...args: unknown[]) => Promise<{ jobs: number; runs: number }>>(),
  reopen: vi.fn()
}))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('./research-watch-owner-client', () => ({ researchChatWaitingCount: mocks.count }))
vi.mock('./research-hub-chat-tabs', () => ({ researchHubClosedChatTabs: () => [] }))
vi.mock('./research-hub-chat-reopen', () => ({ reopenResearchHubClosedChat: mocks.reopen }))

const { announceClosedResearchHubChat, RESEARCH_HUB_TAB_CLOSED_TOAST_ID } =
  await import('./research-hub-chat-tab-undo')
const { announceClosedResearchChatWaiting, RESEARCH_WATCH_HEADS_UP_WAIT_MS } =
  await import('./research-watch-close-notice')

const SCOPE = { hostId: 'local', workspaceId: 'wt-1' }

function toastTexts(): string[] {
  return mocks.toast.mock.calls.map(([text]) => String(text))
}

function toastDescriptions(): (string | undefined)[] {
  return mocks.toast.mock.calls.map(([, options]) => options.description)
}

function announce(title: string, undo = vi.fn(), closedOnHost = true): void {
  announceClosedResearchHubChat({ scope: SCOPE, sessionId: 'chat-1', title, closedOnHost, undo })
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  mocks.toast.mockReset()
  mocks.count.mockReset()
  mocks.reopen.mockReset()
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('closing a chat that waits on jobs', () => {
  it('shows one toast that already says where its results will go, with Undo', async () => {
    mocks.count.mockResolvedValue({ jobs: 15, runs: 0 })
    const undo = vi.fn()
    announce('Method section', undo)
    await vi.waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(toastTexts()).toEqual(['Closed “Method section”'])
    expect(toastDescriptions()).toEqual([
      'This chat was waiting for 15 jobs to end. When they end, a card in this project’s chat lets you send the results on.'
    ])
    const [, options] = mocks.toast.mock.calls[0]
    expect(options).toMatchObject({ id: RESEARCH_HUB_TAB_CLOSED_TOAST_ID })
    options.action.onClick()
    expect(undo).toHaveBeenCalledTimes(1)
    expect(mocks.count).toHaveBeenCalledWith(SCOPE, 'chat-1')
  })

  it('shows the plain line once for a chat that waits on nothing', async () => {
    mocks.count.mockResolvedValue({ jobs: 0, runs: 0 })
    announce('Notes')
    await vi.waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(toastTexts()).toEqual(['Closed “Notes”'])
    expect(toastDescriptions()).toEqual([undefined])
  })

  it('never asks about a tab that only left the strip, as its chat goes on', () => {
    announce('Subtask', vi.fn(), false)
    expect(toastTexts()).toEqual(['Closed “Subtask”'])
    expect(mocks.count).not.toHaveBeenCalled()
  })

  it('shows the plain line when the host cannot be asked', async () => {
    mocks.count.mockRejectedValue(new Error('offline'))
    announce('Notes')
    await vi.waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    expect(toastTexts()).toEqual(['Closed “Notes”'])
  })

  it('from a slow host, shows the plain line and then the longer one in place', async () => {
    vi.useFakeTimers()
    try {
      let answer: (value: { jobs: number; runs: number }) => void = () => undefined
      mocks.count.mockReturnValue(new Promise((resolve) => (answer = resolve)))
      announce('Method section')
      expect(mocks.toast).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(RESEARCH_WATCH_HEADS_UP_WAIT_MS)
      expect(toastTexts()).toEqual(['Closed “Method section”'])
      answer({ jobs: 3, runs: 0 })
      await vi.advanceTimersByTimeAsync(0)
      expect(toastDescriptions()[1]).toBe(
        'This chat was waiting for 3 jobs to end. When they end, a card in this project’s chat lets you send the results on.'
      )
      for (const [, options] of mocks.toast.mock.calls) {
        expect(options).toMatchObject({ id: RESEARCH_HUB_TAB_CLOSED_TOAST_ID })
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not bring back a toast the person already undid', async () => {
    vi.useFakeTimers()
    try {
      let answer: (value: { jobs: number; runs: number }) => void = () => undefined
      mocks.count.mockReturnValue(new Promise((resolve) => (answer = resolve)))
      announce('Method section')
      await vi.advanceTimersByTimeAsync(RESEARCH_WATCH_HEADS_UP_WAIT_MS)
      const [, options] = mocks.toast.mock.calls[0]
      options.action.onClick()
      answer({ jobs: 3, runs: 0 })
      await vi.advanceTimersByTimeAsync(0)
      expect(mocks.toast).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says it in one voice in Korean, whichever toast shows', async () => {
    i18n.addResourceBundle('ko', 'translation', ko, true, true)
    await i18n.changeLanguage('ko')
    mocks.count.mockResolvedValueOnce({ jobs: 0, runs: 0 })
    announce('방법')
    await vi.waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1))
    mocks.count.mockResolvedValueOnce({ jobs: 3, runs: 0 })
    announce('방법')
    await vi.waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(2))
    expect(toastTexts()).toEqual(['“방법” 대화를 닫았어요', '“방법” 대화를 닫았어요'])
    const [, waiting] = toastDescriptions()
    expect(waiting).toBe(
      '이 채팅은 작업 3개가 끝나길 기다리고 있었어요. 끝나면 이 프로젝트 채팅에 카드가 떠서 결과를 이어서 보낼 수 있어요.'
    )
    expect(`${toastTexts().join('')}${waiting}`).not.toMatch(/습니다/)
  })

  it('tells the person in Korean, after a chat was deleted, where its results will go', async () => {
    i18n.addResourceBundle('ko', 'translation', ko, true, true)
    await i18n.changeLanguage('ko')
    mocks.count.mockResolvedValue({ jobs: 3, runs: 2 })
    await announceClosedResearchChatWaiting(SCOPE, 'chat-1')
    expect(toastTexts()).toEqual([
      '이 채팅은 작업 3개와 Run 2개가 끝나길 기다리고 있었어요. 끝나면 이 프로젝트 채팅에 카드가 떠서 결과를 이어서 보낼 수 있어요.'
    ])
  })

  it('stays quiet when the host cannot be asked', async () => {
    mocks.count.mockRejectedValue(new Error('offline'))
    await announceClosedResearchChatWaiting(SCOPE, 'chat-1')
    expect(mocks.toast).not.toHaveBeenCalled()
  })
})
