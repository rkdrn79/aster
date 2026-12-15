// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFixtureHosts, fixtureItem } from './phone-inbox-fixtures'
import { installPhoneInboxHostApi } from './phone-inbox-host-api'
import { openPhoneInboxTarget } from './phone-inbox-open'
import { PhoneInboxSheet } from './PhoneInboxSheet'
import { usePhoneInboxSheet } from './phone-inbox-sheet-store'
import { refreshPhoneInbox, usePhoneInbox } from './phone-inbox-store'
import { proposalRecord } from './sheets/phone-inbox-sheet.test-support'

const tabs = vi.hoisted(() => ({ showPhoneTab: vi.fn() }))
vi.mock('../phone-attention-open', () => tabs)

const memory = fixtureItem('memory', { at: '2026-12-15T10:00:00.000Z' })
const proposal = fixtureItem('proposal', { at: '2026-12-15T08:00:00.000Z' })
const gate = fixtureItem('graph-node', { worktreeId: 'repo-2::/work/rebuttal' })

function servers() {
  return createFixtureHosts({
    vega: {
      name: 'VEGA',
      handler: (method) => {
        if (method === 'researchInbox.list') {
          return { items: [proposal, memory], unreadable: [], at: '' }
        }
        if (method === 'researchProposals.list') {
          return { proposals: [proposalRecord()], unreadable: [] }
        }
        return { records: [], proposals: [] }
      }
    },
    beta: {
      name: 'Beta',
      handler: (method) =>
        method === 'researchInbox.list' ? { items: [gate], unreadable: [], at: '' } : { graphs: [] }
    }
  })
}

beforeEach(() => {
  tabs.showPhoneTab.mockReset()
  usePhoneInbox.setState({ reads: {}, hostNames: {} })
  usePhoneInboxSheet.setState({ open: null, pending: null })
})
afterEach(() => {
  cleanup()
  installPhoneInboxHostApi(null)
})

async function mountWith(api: ReturnType<typeof servers>): Promise<void> {
  installPhoneInboxHostApi(api)
  await refreshPhoneInbox({ api, force: true })
  render(<PhoneInboxSheet />)
}

describe('a tapped push opens its inbox item', () => {
  it('goes to the Inbox tab and opens the item the push names, whichever server holds it', async () => {
    await mountWith(servers())
    act(() =>
      openPhoneInboxTarget({ hostId: null, itemId: proposal.id, worktreeId: null, kind: null })
    )
    expect(tabs.showPhoneTab).toHaveBeenCalledWith('inbox')
    expect(await screen.findByText('Rerun with seed 2')).toBeInTheDocument()
    expect(usePhoneInboxSheet.getState().open).toEqual({ hostId: 'vega', itemId: proposal.id })
  })

  it("opens the project's newest item when the push names the project only", async () => {
    await mountWith(servers())
    act(() =>
      openPhoneInboxTarget({
        hostId: null,
        itemId: null,
        worktreeId: memory.worktreeId,
        kind: null
      })
    )
    await waitFor(() =>
      expect(usePhoneInboxSheet.getState().open).toEqual({ hostId: 'vega', itemId: memory.id })
    )
  })

  it('leaves the person on the list when the item is gone, and forgets the target', async () => {
    await mountWith(servers())
    act(() =>
      openPhoneInboxTarget({ hostId: null, itemId: 'proposal:gone', worktreeId: null, kind: null })
    )
    expect(tabs.showPhoneTab).toHaveBeenCalledWith('inbox')
    await waitFor(() => expect(usePhoneInboxSheet.getState().pending).toBeNull())
    expect(usePhoneInboxSheet.getState().open).toBeNull()
    expect(document.querySelector('[data-phone-inbox-sheet]')).toBeNull()
  })

  it("does not open another server's item that merely shares an id with the one named", async () => {
    await mountWith(servers())
    act(() =>
      openPhoneInboxTarget({ hostId: 'beta', itemId: proposal.id, worktreeId: null, kind: null })
    )
    // The server is named, so the sheet is asked for directly; Beta has no such item, so it shows nothing.
    await waitFor(() => expect(document.querySelector('[data-phone-inbox-sheet]')).toBeNull())
  })
})
