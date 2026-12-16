// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  testClaim,
  testSkeleton
} from '@/features/research/chat-cards/research-chat-card.test-support'
import {
  createFixtureHosts,
  fixtureItem,
  FixtureRpcError,
  staleDecisionError,
  type FixtureHostHandler
} from './phone-inbox-fixtures'
import { installPhoneInboxHostApi, type PhoneInboxHostApi } from './phone-inbox-host-api'
import type { PhoneInboxEntry } from './phone-inbox-model'
import type { PhoneInboxBodyProps } from './phone-inbox-sheet-types'
import { usePhoneInbox } from './phone-inbox-store'
import { PhoneInboxDecisionState } from './PhoneInboxSheetKit'
import { PhoneInboxClaimMismatchSheet } from './sheets/claim-mismatch'
import { PhoneInboxClaimUnbackedSheet } from './sheets/claim-unbacked'
import { PhoneInboxEscalationSheet } from './sheets/escalation'
import { PhoneInboxHeldJobSheet } from './sheets/held-job'
import { PhoneInboxRemoteRunPausedSheet } from './sheets/remote-run-paused'
import { PhoneInboxSkeletonSheet } from './sheets/skeleton'
import { PhoneInboxWatchFailureSheet } from './sheets/watch-failure'
import { PhoneInboxWatchParkedSheet } from './sheets/watch-parked'
import { usePhoneInboxDecision } from './use-phone-inbox-decision'

const chat = vi.hoisted(() => {
  const route: { kind: string; hostName?: string } = { kind: 'session' }
  return { open: vi.fn(), switchToServer: vi.fn(), route }
})
vi.mock('./use-phone-inbox-chat', () => ({
  usePhoneInboxChat: () => ({
    route: chat.route,
    open: chat.open,
    switchToServer: chat.switchToServer
  })
}))

const EMPTY_LIST = { items: [], unreadable: [], at: '' }
const PAPER_LINE = 'LoRA rank 16 reaches 83.0\\% accuracy.'
const SOURCE = [...Array.from({ length: 11 }, (_, i) => `% ${i}`), PAPER_LINE].join('\n')

function entryOf(item = fixtureItem('claim-mismatch')): PhoneInboxEntry {
  return { hostId: 'vega', hostName: 'VEGA', item }
}

function Harness({
  entry,
  api,
  Sheet
}: {
  entry: PhoneInboxEntry
  api: PhoneInboxHostApi
  Sheet: (props: PhoneInboxBodyProps) => React.JSX.Element
}): React.JSX.Element {
  const decision = usePhoneInboxDecision(entry, api)
  return (
    <>
      <Sheet entry={entry} decision={decision} api={api} />
      <PhoneInboxDecisionState decision={decision} />
      {decision.phase.name === 'done' ? (
        <p data-testid="receipt">{decision.phase.receipt}</p>
      ) : null}
    </>
  )
}

function setup(
  item: PhoneInboxEntry['item'],
  Sheet: (props: PhoneInboxBodyProps) => React.JSX.Element,
  handler: FixtureHostHandler = () => ({})
) {
  const api = createFixtureHosts({
    vega: {
      name: 'VEGA',
      handler: (method, params) =>
        method === 'researchInbox.list' ? EMPTY_LIST : handler(method, params)
    }
  })
  installPhoneInboxHostApi(api)
  const entry = entryOf(item)
  render(<Harness entry={entry} api={api} Sheet={Sheet} />)
  return { api, entry }
}

const decideCalls = (api: ReturnType<typeof createFixtureHosts>) =>
  api.calls.filter((call) => call.method !== 'researchInbox.list')

beforeEach(() => {
  chat.open.mockReset()
  chat.switchToServer.mockReset()
  chat.route = { kind: 'session' }
  usePhoneInbox.setState({ reads: {}, hostNames: {} })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  installPhoneInboxHostApi(null)
})

describe('claim mismatch', () => {
  const claimItem = () =>
    fixtureItem('claim-mismatch', { ref: { claim: 'c3', file: 'paper/main.tex', line: 12 } })
  const handler: FixtureHostHandler = (method) => {
    switch (method) {
      case 'researchClaims.audit':
        return { exists: true, summary: {}, claims: [testClaim()] }
      case 'files.readPreview':
        return { content: SOURCE, isBinary: false }
      default:
        return { ok: true }
    }
  }

  it('shows the claim and what changed', async () => {
    setup(claimItem(), PhoneInboxClaimMismatchSheet, handler)
    expect(await screen.findByText('LoRA rank 16 reaches 83.0% accuracy.')).toBeInTheDocument()
    expect(screen.getByText(/lora-r16\/seed-42 · acc \(val\)/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Update text to 84.1%' })).toBeInTheDocument()
  })

  it('reads, writes the guarded line, then records the claim bound to the listed hash', async () => {
    const item = claimItem()
    const { api } = setup(item, PhoneInboxClaimMismatchSheet, handler)
    fireEvent.click(await screen.findByRole('button', { name: 'Update text to 84.1%' }))
    await waitFor(() =>
      expect(screen.getByTestId('receipt')).toHaveTextContent('Wrote 84.1% into the paper')
    )
    expect(decideCalls(api).map((call) => call.method)).toEqual([
      'researchClaims.audit',
      'files.readPreview',
      'files.writeIfUnchanged',
      'researchClaims.refresh'
    ])
    expect(decideCalls(api).at(-1)?.params).toEqual({
      worktree: `id:${item.worktreeId}`,
      claim: 'c3',
      expectedHash: item.contentHash
    })
  })

  it('records nothing when the paper line no longer states the number', async () => {
    const { api } = setup(claimItem(), PhoneInboxClaimMismatchSheet, (method, params) =>
      method === 'files.readPreview'
        ? { content: SOURCE.replace('83.0\\%', 'higher'), isBinary: false }
        : handler(method, params)
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Update text to 84.1%' }))
    expect(
      await screen.findByText(
        'Line 12 of paper/main.tex no longer states this number. Open it to edit by hand.'
      )
    ).toBeInTheDocument()
    expect(decideCalls(api).map((call) => call.method)).not.toContain('files.writeIfUnchanged')
    expect(decideCalls(api).map((call) => call.method)).not.toContain('researchClaims.refresh')
  })

  it('shows "changed since you opened it" with Reload when the claim record moved', async () => {
    const { api } = setup(claimItem(), PhoneInboxClaimMismatchSheet, (method, params) => {
      if (method === 'researchClaims.refresh') {
        throw staleDecisionError()
      }
      return handler(method, params)
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Update text to 84.1%' }))
    expect(await screen.findByText('This changed since you opened it')).toBeInTheDocument()
    const before = api.calls.filter((call) => call.method === 'researchInbox.list').length
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    await waitFor(() =>
      expect(
        api.calls.filter((call) => call.method === 'researchInbox.list').length
      ).toBeGreaterThan(before)
    )
    await waitFor(() => expect(screen.queryByText('This changed since you opened it')).toBeNull())
  })

  it('asks the agent with the claim in the reply', async () => {
    setup(claimItem(), PhoneInboxClaimMismatchSheet, handler)
    fireEvent.click(await screen.findByRole('button', { name: 'Ask the agent' }))
    expect(chat.open).toHaveBeenCalledTimes(1)
    expect(chat.open.mock.calls[0][0]).toContain('Claim: LoRA rank 16 reaches 83.0% accuracy.')
  })

  it('says the server is not connected, or too old, instead of a blank sheet', async () => {
    const { api } = setup(claimItem(), PhoneInboxClaimMismatchSheet, handler)
    cleanup()
    api.setOffline('vega', true)
    render(<Harness entry={entryOf(claimItem())} api={api} Sheet={PhoneInboxClaimMismatchSheet} />)
    expect(await screen.findByText(/Server not connected/)).toBeInTheDocument()
    cleanup()
    api.setOffline('vega', false)
    api.setHandler('vega', () => {
      throw new FixtureRpcError('method_not_found')
    })
    render(<Harness entry={entryOf(claimItem())} api={api} Sheet={PhoneInboxClaimMismatchSheet} />)
    expect(await screen.findByText(/older Aster/)).toBeInTheDocument()
  })
})

describe('numbers without a claim', () => {
  const item = () => fixtureItem('claim-unbacked', { ref: { file: 'paper/main.tex', count: 7 } })
  const numbers = Array.from({ length: 7 }, (_, index) => ({
    file: 'paper/main.tex',
    line: 10 + index,
    text: `${80 + index}.0\\%`,
    context: `result ${index}`
  }))
  const handler: FixtureHostHandler = (method) =>
    method === 'researchClaims.scan'
      ? {
          files: ['paper/main.tex'],
          numbers: 9,
          backed: 2,
          unbacked: [...numbers, { ...numbers[0], file: 'other.tex' }]
        }
      : {}

  it('lists the first five of that file and counts the rest', async () => {
    setup(item(), PhoneInboxClaimUnbackedSheet, handler)
    expect(
      await screen.findByText('7 result numbers in the paper are not tied to a Run')
    ).toBeInTheDocument()
    expect(screen.getByText('80.0%')).toBeInTheDocument()
    expect(screen.queryByText('85.0%')).toBeNull()
    expect(screen.getByText('and 2 more')).toBeInTheDocument()
  })

  it('leaves them with "Not now", bound to the listed hash', async () => {
    const entryItem = item()
    const { api } = setup(entryItem, PhoneInboxClaimUnbackedSheet, handler)
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(screen.getByTestId('receipt')).toHaveTextContent('Left 7 numbers'))
    expect(decideCalls(api).at(-1)).toMatchObject({
      method: 'researchInbox.dismiss',
      params: { id: entryItem.id, expectedHash: entryItem.contentHash }
    })
  })

  it('asks the agent to back them', async () => {
    setup(item(), PhoneInboxClaimUnbackedSheet, handler)
    fireEvent.click(await screen.findByRole('button', { name: 'Ask the agent to back them' }))
    expect(chat.open.mock.calls[0][0]).toContain('paper/main.tex:10  80.0%  result 0')
  })
})

describe('writing skeleton', () => {
  const handler: FixtureHostHandler = (method) =>
    method === 'researchWriting.skeletons' ? { skeletons: [testSkeleton()] } : { confirmed: true }

  it('shows the outline read-only and confirms it bound to the listed hash', async () => {
    const item = fixtureItem('skeleton', { ref: { section: 'intro' } })
    const { api } = setup(item, PhoneInboxSkeletonSheet, handler)
    expect(
      await screen.findByText('Streaming LLMs collapse past the training length.')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() =>
      expect(screen.getByTestId('receipt')).toHaveTextContent('Confirmed the introduction skeleton')
    )
    expect(decideCalls(api).at(-1)).toEqual({
      hostId: 'vega',
      method: 'researchWriting.skeletonConfirm',
      params: {
        worktree: `id:${item.worktreeId}`,
        section: 'intro',
        expectedHash: item.contentHash
      }
    })
  })

  it('does not offer Confirm while a required line is empty', async () => {
    const draft = testSkeleton({
      lines: testSkeleton().lines.map((line) => (line.key === 'GAP' ? { ...line, text: '' } : line))
    })
    setup(
      fixtureItem('skeleton', { ref: { section: 'intro' } }),
      PhoneInboxSkeletonSheet,
      (method) => (method === 'researchWriting.skeletons' ? { skeletons: [draft] } : {})
    )
    expect(await screen.findByRole('button', { name: 'Confirm' })).toBeDisabled()
  })
})

describe('watch that did not wake the agent', () => {
  it('sends the wake-up again by watch id', async () => {
    const { api } = setup(fixtureItem('watch-failure'), PhoneInboxWatchFailureSheet)
    fireEvent.click(screen.getByRole('button', { name: 'Send it again' }))
    await waitFor(() => expect(screen.getByTestId('receipt')).toBeInTheDocument())
    expect(decideCalls(api)).toEqual([
      { hostId: 'vega', method: 'researchRun.watchWake', params: { id: 'w-9' } }
    ])
  })

  it('asks the agent to check the Run, or dismisses bound to the hash', async () => {
    const item = fixtureItem('watch-failure')
    const { api } = setup(item, PhoneInboxWatchFailureSheet)
    fireEvent.click(screen.getByRole('button', { name: 'Ask the agent to check' }))
    expect(chat.open.mock.calls[0][0]).toContain('watch w-9 on lora-rank/run-4')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(decideCalls(api)).toHaveLength(1))
    expect(decideCalls(api)[0]).toMatchObject({
      method: 'researchInbox.dismiss',
      params: { expectedHash: item.contentHash }
    })
  })
})

describe('results kept for a closed chat', () => {
  it('says why, and reopens the closed chat on the server bound to the hash', async () => {
    const item = fixtureItem('watch-parked')
    const { api } = setup(item, PhoneInboxWatchParkedSheet, () => ({
      ok: true,
      action: 'reopen',
      released: 15,
      moved: 0,
      sessionId: 'session-closed'
    }))
    expect(
      screen.getByText(
        'The chat ‘Method section’ was closed, so the results of 15 jobs could not reach it'
      )
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reopen the closed chat and send' }))
    await waitFor(() =>
      expect(screen.getByTestId('receipt')).toHaveTextContent(
        'Reopened the closed chat and sent its results there'
      )
    )
    expect(decideCalls(api)).toEqual([
      {
        hostId: 'vega',
        method: 'researchRun.watchParked',
        params: {
          worktree: `id:${item.worktreeId}`,
          owner: 'session-closed',
          action: 'reopen',
          expectedHash: item.contentHash
        }
      }
    ])
  })

  it('says why nothing happened when the server could not reopen the chat', async () => {
    setup(fixtureItem('watch-parked'), PhoneInboxWatchParkedSheet, () => ({
      ok: false,
      reason: 'chat-gone',
      message: 'That chat is no longer on this host.'
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Reopen the closed chat and send' }))
    await waitFor(() =>
      expect(screen.getByTestId('receipt')).toHaveTextContent(
        'That chat can no longer be opened. Let this chat take over instead.'
      )
    )
  })
})

describe('escalation', () => {
  it('replies in the chat with a question built from the rule, never agent text', () => {
    setup(fixtureItem('escalation'), PhoneInboxEscalationSheet)
    expect(screen.getByText('loop-guard')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reply in the chat' }))
    expect(chat.open).toHaveBeenCalledTimes(1)
    expect(chat.open.mock.calls[0][0]).toContain('(loop-guard)')
  })

  it('offers to open the other server when the item is not on the one the phone drives', () => {
    chat.route = { kind: 'other-server', hostName: 'Beta' }
    setup(fixtureItem('escalation'), PhoneInboxEscalationSheet)
    expect(screen.getByText(/This is on Beta/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open on Beta' }))
    expect(chat.switchToServer).toHaveBeenCalledTimes(1)
    expect(chat.open).not.toHaveBeenCalled()
  })
})

describe('held job', () => {
  it('shows the job, its GPUs and server', () => {
    setup(fixtureItem('held-job'), PhoneInboxHeldJobSheet)
    expect(screen.getByText('48213')).toBeInTheDocument()
    expect(screen.getByText('VEGA')).toBeInTheDocument()
  })

  it('releases at once, bound to the hash', async () => {
    const item = fixtureItem('held-job')
    const { api } = setup(item, PhoneInboxHeldJobSheet)
    fireEvent.click(screen.getByRole('button', { name: 'Release' }))
    await waitFor(() =>
      expect(screen.getByTestId('receipt')).toHaveTextContent('Released job 48213')
    )
    expect(decideCalls(api)).toEqual([
      {
        hostId: 'vega',
        method: 'researchGpu.release',
        params: { jobId: '48213', expectedHash: item.contentHash }
      }
    ])
  })

  it('cancels only on the second tap, and the first tap sends nothing', async () => {
    const item = fixtureItem('held-job')
    const { api } = setup(item, PhoneInboxHeldJobSheet)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel job' }))
    expect(decideCalls(api)).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the job?' }))
    await waitFor(() =>
      expect(screen.getByTestId('receipt')).toHaveTextContent('Cancelled job 48213')
    )
    expect(decideCalls(api)).toEqual([
      {
        hostId: 'vega',
        method: 'researchGpu.cancelHeld',
        params: { jobId: '48213', expectedHash: item.contentHash }
      }
    ])
  })

  it('asks again from the start when the second tap does not come', () => {
    vi.useFakeTimers()
    setup(fixtureItem('held-job'), PhoneInboxHeldJobSheet)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel job' }))
    expect(screen.getByRole('button', { name: 'Cancel the job?' })).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(4_500)
    })
    expect(screen.getByRole('button', { name: 'Cancel job' })).toBeInTheDocument()
  })

  it('shows the stale banner when the job was already released elsewhere', async () => {
    setup(fixtureItem('held-job'), PhoneInboxHeldJobSheet, () => {
      throw staleDecisionError()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Release' }))
    expect(await screen.findByText('This changed since you opened it')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  })

  it('says nothing was sent when the server is not connected, and an old server by name', async () => {
    const { api } = setup(fixtureItem('held-job'), PhoneInboxHeldJobSheet)
    api.setOffline('vega', true)
    fireEvent.click(screen.getByRole('button', { name: 'Release' }))
    expect(await screen.findByText(/Server not connected\. Nothing was sent/)).toBeInTheDocument()
    api.setOffline('vega', false)
    api.setHandler('vega', () => {
      throw new FixtureRpcError('method_not_found')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Release' }))
    expect(await screen.findByText(/older Aster/)).toBeInTheDocument()
  })
})

describe('Run waiting for the Mac', () => {
  it('says results return when the Mac reconnects and only offers to hide the note', async () => {
    const item = fixtureItem('remote-run-paused')
    const { api } = setup(item, PhoneInboxRemoteRunPausedSheet)
    expect(screen.getByText(/Its results come back when your Mac reconnects/)).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(decideCalls(api)).toHaveLength(1))
    expect(decideCalls(api)[0]).toMatchObject({
      method: 'researchInbox.dismiss',
      params: { id: item.id, expectedHash: item.contentHash }
    })
  })
})
