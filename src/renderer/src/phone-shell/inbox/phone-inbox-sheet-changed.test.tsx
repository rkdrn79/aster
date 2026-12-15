// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createFixtureHosts, fixtureItem, staleDecisionError } from './phone-inbox-fixtures'
import { installPhoneInboxHostApi } from './phone-inbox-host-api'
import { PhoneInboxSheet } from './PhoneInboxSheet'
import { usePhoneInboxSheet } from './phone-inbox-sheet-store'
import { refreshPhoneInbox, usePhoneInbox } from './phone-inbox-store'
import { proposalRecord } from './sheets/phone-inbox-sheet.test-support'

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

/** A server whose proposal is rewritten after the phone opened it, with no answer sent yet. */
function server() {
  let version: 'old' | 'new' = 'old'
  const api = createFixtureHosts({
    vega: {
      name: 'VEGA',
      handler: (method) => {
        if (method === 'researchInbox.list') {
          return {
            items: [
              fixtureItem('proposal', { contentHash: version === 'old' ? HASH_OLD : HASH_NEW })
            ],
            unreadable: [],
            at: ''
          }
        }
        if (method === 'researchProposals.list') {
          return {
            proposals: [
              proposalRecord({
                rationale: version === 'old' ? 'Old rationale' : 'Rewritten rationale'
              })
            ],
            unreadable: []
          }
        }
        return { proposal: proposalRecord({ state: 'approved' }) }
      }
    }
  })
  return { api, rewrite: () => (version = 'new') }
}

describe('a record that changes while its sheet is open', () => {
  it('does not swap what the person is reading: it says so, and Reload shows the new record', async () => {
    const { api, rewrite } = server()
    installPhoneInboxHostApi(api)
    await refreshPhoneInbox({ api, force: true })
    usePhoneInboxSheet.getState().openItem('vega', fixtureItem('proposal').id)
    render(<PhoneInboxSheet />)
    expect(await screen.findByText('Old rationale')).toBeInTheDocument()

    rewrite()
    await act(async () => {
      await refreshPhoneInbox({ api, force: true })
    })
    // The refresh brought a new hash. The sheet must not quietly show it with Approve live.
    expect(await screen.findByText('This changed since you opened it')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(screen.queryByText('Rewritten rationale')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(await screen.findByText('Rewritten rationale')).toBeInTheDocument()
    expect(screen.queryByText('This changed since you opened it')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() =>
      expect(api.calls.some((call) => call.method === 'researchProposals.decide')).toBe(true)
    )
    const decide = api.calls.find((call) => call.method === 'researchProposals.decide')
    expect(decide?.params).toMatchObject({ expectedHash: HASH_NEW })
  })

  it('leaves an untouched record alone when a refresh brings the same hash', async () => {
    const { api } = server()
    installPhoneInboxHostApi(api)
    await refreshPhoneInbox({ api, force: true })
    usePhoneInboxSheet.getState().openItem('vega', fixtureItem('proposal').id)
    render(<PhoneInboxSheet />)
    await screen.findByText('Old rationale')
    await act(async () => {
      await refreshPhoneInbox({ api, force: true })
    })
    expect(screen.queryByText('This changed since you opened it')).toBeNull()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled()
  })

  it('hides the old record once the server refused an answer to it, so it is not sent twice', async () => {
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: (method) => {
          if (method === 'researchInbox.list') {
            return { items: [fixtureItem('proposal')], unreadable: [], at: '' }
          }
          if (method === 'researchProposals.list') {
            return { proposals: [proposalRecord()], unreadable: [] }
          }
          throw staleDecisionError()
        }
      }
    })
    installPhoneInboxHostApi(api)
    await refreshPhoneInbox({ api, force: true })
    usePhoneInboxSheet.getState().openItem('vega', fixtureItem('proposal').id)
    render(<PhoneInboxSheet />)
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    expect(await screen.findByText('This changed since you opened it')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(api.calls.filter((call) => call.method === 'researchProposals.decide')).toHaveLength(1)
  })
})
