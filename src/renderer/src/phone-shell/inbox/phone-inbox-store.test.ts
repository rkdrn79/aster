import { beforeEach, describe, expect, it } from 'vitest'
import { fixtureItem, createFixtureHosts, FixtureRpcError } from './phone-inbox-fixtures'
import {
  findPhoneInboxEntry,
  refreshPhoneInbox,
  selectPhoneInboxEntries,
  usePhoneInbox
} from './phone-inbox-store'

const list = (...items: unknown[]) => ({ items, unreadable: [], at: '2026-12-15T12:00:00Z' })

beforeEach(() => {
  usePhoneInbox.setState({ reads: {}, hostNames: {} })
})

describe('the merged inbox of several servers', () => {
  it('reads each server on its own and merges what they answer', async () => {
    const api = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) },
      beta: {
        name: 'Beta',
        handler: () => list(fixtureItem('graph-node'), fixtureItem('memory'))
      }
    })
    await refreshPhoneInbox({ api, force: true })
    const entries = selectPhoneInboxEntries(usePhoneInbox.getState())
    expect(entries.map((e) => `${e.hostName}:${e.item.kind}`).sort()).toEqual([
      'Beta:graph-node',
      'Beta:memory',
      'VEGA:proposal'
    ])
    expect(api.calls.map((call) => call.method)).toEqual([
      'researchInbox.list',
      'researchInbox.list'
    ])
  })

  it('shows "not connected" for a server that is down without hiding the others', async () => {
    const api = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) },
      beta: { name: 'Beta', handler: () => list(fixtureItem('memory')) }
    })
    api.setOffline('beta', true)
    await refreshPhoneInbox({ api, force: true })
    const { reads } = usePhoneInbox.getState()
    expect(reads.vega.status).toBe('ready')
    expect(reads.beta.status).toBe('offline')
    expect(selectPhoneInboxEntries(usePhoneInbox.getState()).map((e) => e.hostName)).toEqual([
      'VEGA'
    ])
  })

  it('keeps what an offline server said last, so a tapped push still finds its item', async () => {
    const memory = fixtureItem('memory')
    const api = createFixtureHosts({ beta: { name: 'Beta', handler: () => list(memory) } })
    await refreshPhoneInbox({ api, force: true })
    api.setOffline('beta', true)
    await refreshPhoneInbox({ api, force: true })
    expect(usePhoneInbox.getState().reads.beta.status).toBe('offline')
    expect(findPhoneInboxEntry(usePhoneInbox.getState(), 'beta', memory.id)?.item.id).toBe(
      memory.id
    )
  })

  it('recovers when the server comes back', async () => {
    const api = createFixtureHosts({
      beta: { name: 'Beta', handler: () => list(fixtureItem('memory')) }
    })
    api.setOffline('beta', true)
    await refreshPhoneInbox({ api, force: true })
    api.setOffline('beta', false)
    await refreshPhoneInbox({ api, force: true })
    expect(usePhoneInbox.getState().reads.beta.status).toBe('ready')
  })

  it('marks a server older than the inbox, and does not ask it again', async () => {
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: () => {
          throw new FixtureRpcError('method_not_found')
        }
      }
    })
    await refreshPhoneInbox({ api, force: true })
    expect(usePhoneInbox.getState().reads.vega.status).toBe('update-needed')
    await refreshPhoneInbox({ api })
    expect(api.calls).toHaveLength(1)
  })

  it('reports workspaces a server could not read, and kinds this build does not know', async () => {
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: () => ({
          items: [fixtureItem('proposal'), { ...fixtureItem('memory'), kind: 'from-the-future' }],
          unreadable: [{ worktreeId: 'w', reason: 'unreadable ledger' }],
          at: ''
        })
      }
    })
    await refreshPhoneInbox({ api, force: true })
    const read = usePhoneInbox.getState().reads.vega
    expect(read).toMatchObject({ status: 'ready', skipped: 1 })
    expect(read.status === 'ready' && read.unreadable).toEqual([
      { worktreeId: 'w', reason: 'unreadable ledger' }
    ])
  })

  it('does not read a server twice inside a few seconds, and shares a read in flight', async () => {
    const api = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) }
    })
    await Promise.all([refreshPhoneInbox({ api }), refreshPhoneInbox({ api })])
    await refreshPhoneInbox({ api })
    expect(api.calls).toHaveLength(1)
    await refreshPhoneInbox({ api, force: true })
    expect(api.calls).toHaveLength(2)
  })

  it('drops the rows of a server the phone forgot', async () => {
    const both = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) },
      beta: { name: 'Beta', handler: () => list(fixtureItem('memory')) }
    })
    await refreshPhoneInbox({ api: both, force: true })
    const onlyVip = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) }
    })
    await refreshPhoneInbox({ api: onlyVip })
    expect(Object.keys(usePhoneInbox.getState().reads)).toEqual(['vega'])
  })

  it('names an error that is neither offline nor old, and keeps the last items', async () => {
    const api = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => list(fixtureItem('proposal')) }
    })
    await refreshPhoneInbox({ api, force: true })
    api.setHandler('vega', () => {
      throw new FixtureRpcError('internal_error', 'ledger exploded')
    })
    await refreshPhoneInbox({ api, force: true })
    expect(usePhoneInbox.getState().reads.vega).toMatchObject({
      status: 'error',
      message: 'ledger exploded'
    })
    expect(
      findPhoneInboxEntry(usePhoneInbox.getState(), 'vega', fixtureItem('proposal').id)
    ).not.toBeNull()
  })
})
