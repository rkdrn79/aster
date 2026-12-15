// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFixtureHosts, fixtureItem, staleDecisionError } from '../phone-inbox-fixtures'
import { installPhoneInboxHostApi } from '../phone-inbox-host-api'
import { PhoneInboxSheet } from '../PhoneInboxSheet'
import { usePhoneInboxSheet } from '../phone-inbox-sheet-store'
import { refreshPhoneInbox, usePhoneInbox } from '../phone-inbox-store'
import { proposalRecord } from './phone-inbox-sheet.test-support'

const HASH_OLD = 'a'.repeat(32)
const HASH_NEW = 'b'.repeat(32)

beforeEach(() => {
  usePhoneInbox.setState({ reads: {}, hostNames: {} })
  usePhoneInboxSheet.setState({ open: null, pending: null })
})
afterEach(() => {
  cleanup()
  installPhoneInboxHostApi(null)
})

/** A server whose proposal is rewritten (new hash, new rationale) between the phone's read and its answer. */
function rewritingServer() {
  let version: 'old' | 'new' = 'old'
  const decide = vi.fn((params: unknown) => {
    if (version === 'old') {
      version = 'new'
      throw staleDecisionError()
    }
    return { proposal: proposalRecord({ state: 'approved' }), params }
  })
  const api = createFixtureHosts({
    vega: {
      name: 'VEGA',
      handler: (method, params) => {
        if (method === 'researchInbox.list') {
          return {
            items: [
              fixtureItem('proposal', {
                contentHash: version === 'old' ? HASH_OLD : HASH_NEW
              })
            ],
            unreadable: [],
            at: ''
          }
        }
        if (method === 'researchProposals.list') {
          return {
            proposals: [
              proposalRecord({
                rationale: version === 'old' ? 'Old rationale' : 'New rationale after the rewrite'
              })
            ],
            unreadable: []
          }
        }
        if (method === 'researchProposals.decide') {
          return decide(params)
        }
        throw new Error(`unscripted ${method}`)
      }
    }
  })
  return { api, decide }
}

describe('a decision on a record that changed', () => {
  it('says so, reloads the record on Reload, and the next answer carries the new hash', async () => {
    const { api } = rewritingServer()
    installPhoneInboxHostApi(api)
    await refreshPhoneInbox({ api, force: true })
    const itemId = fixtureItem('proposal').id
    usePhoneInboxSheet.getState().openItem('vega', itemId)
    render(<PhoneInboxSheet />)

    expect(await screen.findByText('Old rationale')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(await screen.findByText('This changed since you opened it')).toBeInTheDocument()
    // The refusal recorded nothing: it was sent once, with the hash the phone had listed.
    const decides = () => api.calls.filter((call) => call.method === 'researchProposals.decide')
    expect(decides()).toHaveLength(1)
    expect(decides()[0].params).toMatchObject({ expectedHash: HASH_OLD })

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(await screen.findByText('New rationale after the rewrite')).toBeInTheDocument()
    expect(screen.queryByText('This changed since you opened it')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(decides()).toHaveLength(2))
    expect(decides()[1].params).toMatchObject({ expectedHash: HASH_NEW })
    expect(await screen.findByText('Approved “Rerun with seed 2”')).toBeInTheDocument()
  })

  it('shows the receipt after the answer even though the item leaves the list', async () => {
    let listed = true
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: (method) => {
          if (method === 'researchInbox.list') {
            return { items: listed ? [fixtureItem('proposal')] : [], unreadable: [], at: '' }
          }
          if (method === 'researchProposals.list') {
            return { proposals: [proposalRecord()], unreadable: [] }
          }
          listed = false
          return { proposal: proposalRecord({ state: 'rejected' }) }
        }
      }
    })
    installPhoneInboxHostApi(api)
    await refreshPhoneInbox({ api, force: true })
    usePhoneInboxSheet.getState().openItem('vega', fixtureItem('proposal').id)
    render(<PhoneInboxSheet />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    expect(await screen.findByText('Rejected “Rerun with seed 2”')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()
  })

  it('says the item is gone when another place decided it and the list no longer has it', async () => {
    let listed = true
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: (method) => {
          if (method === 'researchInbox.list') {
            return { items: listed ? [fixtureItem('proposal')] : [], unreadable: [], at: '' }
          }
          return { proposals: [proposalRecord()], unreadable: [] }
        }
      }
    })
    installPhoneInboxHostApi(api)
    await refreshPhoneInbox({ api, force: true })
    usePhoneInboxSheet.getState().openItem('vega', fixtureItem('proposal').id)
    render(<PhoneInboxSheet />)
    await screen.findByRole('button', { name: 'Approve' })
    listed = false
    await refreshPhoneInbox({ api, force: true })
    expect(await screen.findByText(/no longer waiting/)).toBeInTheDocument()
  })
})
