// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFixtureHosts,
  FIXTURE_NOW,
  fixtureItem,
  FixtureRpcError
} from './phone-inbox-fixtures'
import { refreshPhoneInbox, usePhoneInbox } from './phone-inbox-store'
import { usePhoneInboxSheet } from './phone-inbox-sheet-store'
import { PhoneInboxScreen } from './PhoneInboxScreen'

const list = (...items: unknown[]) => ({ items, unreadable: [], at: '2026-12-15T12:00:00Z' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(FIXTURE_NOW)
  usePhoneInbox.setState({ reads: {}, hostNames: {} })
  usePhoneInboxSheet.setState({ open: null, pending: null })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

async function show(api: ReturnType<typeof createFixtureHosts>): Promise<void> {
  await refreshPhoneInbox({ api, force: true })
  render(<PhoneInboxScreen />)
}

describe('the phone inbox list', () => {
  it('lists what needs the person now first, then the rest, oldest wait on top', async () => {
    await show(
      createFixtureHosts({
        vega: {
          name: 'VEGA',
          handler: () =>
            list(
              fixtureItem('memory', { at: '2026-12-15T10:00:00.000Z' }),
              fixtureItem('proposal', { at: '2026-12-15T06:00:00.000Z' }),
              fixtureItem('graph-node', { at: '2026-12-15T11:00:00.000Z' })
            )
        }
      })
    )
    const sections = screen.getAllByRole('region')
    expect(sections.map((section) => section.getAttribute('aria-label'))).toEqual([
      'Needs you now',
      'Waiting for you'
    ])
    expect(
      within(sections[0])
        .getAllByRole('button')
        .map((row) => row.getAttribute('data-phone-inbox-row'))
    ).toEqual(['graph-node'])
    expect(
      within(sections[1])
        .getAllByRole('button')
        .map((row) => row.getAttribute('data-phone-inbox-row'))
    ).toEqual(['proposal', 'memory'])
  })

  it('shows what each one is, what it says, and how long it has waited', async () => {
    await show(
      createFixtureHosts({
        vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) }
      })
    )
    const row = screen.getByRole('button', { name: /Rerun with seed 2/ })
    expect(row).toHaveTextContent('Run proposal')
    expect(row).toHaveTextContent('Waiting 3h')
    expect(row).not.toHaveTextContent('VEGA')
  })

  it('marks an urgent item for a screen reader without a pill', async () => {
    await show(
      createFixtureHosts({
        vega: { name: 'VEGA', handler: () => list(fixtureItem('held-job')) }
      })
    )
    const row = screen.getByRole('button', { name: /Job 48213/ })
    expect(row).toHaveAttribute('data-urgency', 'high')
    expect(within(row).getByText('Needs you now')).toHaveClass('sr-only')
  })

  it('merges servers into one list and names the server and project of each row', async () => {
    await show(
      createFixtureHosts({
        vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) },
        beta: {
          name: 'Beta',
          handler: () => list(fixtureItem('memory', { projectName: 'rebuttal' }))
        }
      })
    )
    expect(screen.getByRole('button', { name: /Rerun with seed 2/ })).toHaveTextContent(
      'VEGA · lora'
    )
    expect(screen.getByRole('button', { name: /Seed 3 diverges/ })).toHaveTextContent(
      'Beta · rebuttal'
    )
  })

  it('says "Server not connected" for a server that is down, and still lists the others', async () => {
    const api = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) },
      beta: { name: 'Beta', handler: () => list(fixtureItem('memory')) }
    })
    api.setOffline('beta', true)
    await show(api)
    expect(screen.getByRole('button', { name: /Rerun with seed 2/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Seed 3 diverges/ })).toBeNull()
    const note = screen
      .getByText('Beta · Server not connected')
      .closest('[data-phone-inbox-host-note]')
    expect(note).toHaveTextContent('Not reached yet')
  })

  it('says when a server last answered once it has gone quiet', async () => {
    const api = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) },
      beta: { name: 'Beta', handler: () => list(fixtureItem('memory')) }
    })
    await refreshPhoneInbox({ api, force: true })
    vi.setSystemTime(FIXTURE_NOW + 40 * 60_000)
    api.setOffline('beta', true)
    await refreshPhoneInbox({ api, force: true })
    vi.setSystemTime(FIXTURE_NOW + 55 * 60_000)
    render(<PhoneInboxScreen />)
    const note = screen
      .getByText('Beta · Server not connected')
      .closest('[data-phone-inbox-host-note]')
    expect(note).toHaveTextContent('Last seen 55m ago')
  })

  it('tells a server older than the inbox to update, without calling the inbox empty', async () => {
    await show(
      createFixtureHosts({
        vega: {
          name: 'VEGA',
          handler: () => {
            throw new FixtureRpcError('method_not_found')
          }
        }
      })
    )
    expect(screen.getByText(/runs an older Aster/)).toBeInTheDocument()
    expect(screen.queryByText('Nothing waiting for you')).toBeNull()
  })

  it('says nothing is waiting only when every server answered with nothing', async () => {
    await show(
      createFixtureHosts({
        vega: { name: 'VEGA', handler: () => list() },
        beta: { name: 'Beta', handler: () => list() }
      })
    )
    expect(screen.getByText('Nothing waiting for you')).toBeInTheDocument()
  })

  it('reports projects it could not read and kinds it does not know', async () => {
    await show(
      createFixtureHosts({
        vega: {
          name: 'VEGA',
          handler: () => ({
            items: [fixtureItem('proposal'), { ...fixtureItem('memory'), kind: 'from-the-future' }],
            unreadable: [{ worktreeId: 'w', reason: 'broken ledger' }],
            at: ''
          })
        }
      })
    )
    expect(screen.getByText('1 project could not be read')).toBeInTheDocument()
    expect(screen.getByText('1 more needs a newer Aster')).toBeInTheDocument()
  })

  it("opens the item's decision sheet on its own server when a row is tapped", async () => {
    const item = fixtureItem('proposal')
    await show(createFixtureHosts({ vega: { name: 'VEGA', handler: () => list(item) } }))
    fireEvent.click(screen.getByRole('button', { name: /Rerun with seed 2/ }))
    expect(usePhoneInboxSheet.getState().open).toEqual({ hostId: 'vega', itemId: item.id })
  })

  it('gives every row at least a 60 px target', async () => {
    await show(
      createFixtureHosts({ vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) } })
    )
    expect(screen.getByRole('button', { name: /Rerun with seed 2/ })).toHaveClass('min-h-15')
  })
})
