import { describe, expect, it } from 'vitest'
import { fixtureItem, fixtureItemsOfEveryKind } from './phone-inbox-fixtures'
import {
  groupPhoneInbox,
  phoneInboxContext,
  phoneInboxKindLabel,
  phoneInboxPlace,
  resolvePhoneInboxTarget,
  type PhoneInboxEntry
} from './phone-inbox-model'
import {
  parseResearchInboxList,
  RESEARCH_INBOX_ITEM_KINDS
} from '../../../../shared/research/research-inbox'

const entry = (
  hostId: string,
  item = fixtureItem('proposal'),
  hostName = hostId
): PhoneInboxEntry => ({
  hostId,
  hostName,
  item
})

describe('parsing a server answer', () => {
  it('reads an item of every kind the contract lists', () => {
    const items = fixtureItemsOfEveryKind()
    const list = parseResearchInboxList({ items, unreadable: [], at: '2026-12-15T12:00:00Z' })
    expect(list.items.map((item) => item.kind)).toEqual([...RESEARCH_INBOX_ITEM_KINDS])
    expect(list.skipped).toBe(0)
  })

  it('skips a kind this build does not know and says how many, instead of failing the list', () => {
    const items = [fixtureItem('proposal'), { ...fixtureItem('memory'), kind: 'from-the-future' }]
    const list = parseResearchInboxList({ items, unreadable: [], at: '' })
    expect(list.items).toHaveLength(1)
    expect(list.skipped).toBe(1)
  })

  it('keeps the workspaces the server could not read', () => {
    const list = parseResearchInboxList({
      items: [],
      unreadable: [{ worktreeId: 'w', reason: 'broken ledger' }],
      at: ''
    })
    expect(list.unreadable).toEqual([{ worktreeId: 'w', reason: 'broken ledger' }])
  })
})

describe('grouping the inbox', () => {
  it('puts urgent items first and the longest-waiting one on top of each group', () => {
    const older = fixtureItem('proposal', { at: '2026-12-15T06:00:00.000Z' })
    const newer = fixtureItem('memory', { at: '2026-12-15T10:00:00.000Z' })
    const gate = fixtureItem('graph-node', { at: '2026-12-15T11:00:00.000Z' })
    const held = fixtureItem('held-job', { at: '2026-12-15T08:00:00.000Z' })
    const groups = groupPhoneInbox([
      entry('a', newer),
      entry('a', gate),
      entry('a', older),
      entry('a', held)
    ])
    expect(groups.map((group) => group.key)).toEqual(['now', 'waiting'])
    expect(groups[0].entries.map((e) => e.item.kind)).toEqual(['held-job', 'graph-node'])
    expect(groups[1].entries.map((e) => e.item.kind)).toEqual(['proposal', 'memory'])
  })

  it('leaves out a group with nothing in it, and yields none for an empty inbox', () => {
    expect(groupPhoneInbox([])).toEqual([])
    expect(groupPhoneInbox([entry('a')]).map((group) => group.key)).toEqual(['waiting'])
  })

  it('merges servers into one list ordered by how long each item has waited', () => {
    const vega = entry('vega', fixtureItem('proposal', { at: '2026-12-15T10:00:00.000Z' }), 'VEGA')
    const beta = entry('beta', fixtureItem('memory', { at: '2026-12-15T07:00:00.000Z' }), 'Beta')
    const [group] = groupPhoneInbox([vega, beta])
    expect(group.entries.map((e) => e.hostName)).toEqual(['Beta', 'VEGA'])
  })

  it('sorts an item whose time is unreadable last, not first', () => {
    const odd = entry('a', fixtureItem('proposal', { at: 'not a time' }))
    const fine = entry('a', fixtureItem('memory'))
    expect(groupPhoneInbox([odd, fine])[0].entries.map((e) => e.item.kind)).toEqual([
      'memory',
      'proposal'
    ])
  })
})

describe('naming where an item belongs', () => {
  it('names the server and project only when the list mixes them', () => {
    const one = [entry('a', fixtureItem('proposal'), 'VEGA')]
    expect(phoneInboxContext(one)).toEqual({ showHost: false, showProject: false })
    const mixed = [
      entry('a', fixtureItem('proposal'), 'VEGA'),
      entry('b', fixtureItem('memory', { projectName: 'rebuttal' }), 'Beta')
    ]
    const context = phoneInboxContext(mixed)
    expect(context).toEqual({ showHost: true, showProject: true })
    expect(phoneInboxPlace(mixed[1], context)).toBe('Beta · rebuttal')
    expect(phoneInboxPlace(one[0], { showHost: false, showProject: false })).toBeNull()
  })

  it('has a label for every kind', () => {
    for (const kind of RESEARCH_INBOX_ITEM_KINDS) {
      expect(phoneInboxKindLabel(kind).length).toBeGreaterThan(0)
    }
  })
})

describe('resolving a tapped push to an item', () => {
  const entries = [
    entry('vega', fixtureItem('proposal', { at: '2026-12-15T08:00:00.000Z' })),
    entry('vega', fixtureItem('memory', { at: '2026-12-15T09:00:00.000Z' })),
    entry('beta', fixtureItem('graph-node', { worktreeId: 'w2' }))
  ]

  it('finds an item by id on its server', () => {
    const target = { hostId: 'vega', itemId: entries[1].item.id, worktreeId: null, kind: null }
    expect(resolvePhoneInboxTarget(entries, target)).toBe(entries[1])
  })

  it('finds an item by id alone when the push does not say which server', () => {
    const target = { hostId: null, itemId: entries[2].item.id, worktreeId: null, kind: null }
    expect(resolvePhoneInboxTarget(entries, target)).toBe(entries[2])
  })

  it('does not open an item of another server that happens to share an id', () => {
    const target = { hostId: 'beta', itemId: entries[0].item.id, worktreeId: null, kind: null }
    expect(resolvePhoneInboxTarget(entries, target)).toBeNull()
  })

  it('falls back to the newest item of the project, preferring the pushed kind', () => {
    const target = {
      hostId: null,
      itemId: null,
      worktreeId: entries[0].item.worktreeId,
      kind: 'proposal' as const
    }
    expect(resolvePhoneInboxTarget(entries, target)?.item.kind).toBe('proposal')
    expect(resolvePhoneInboxTarget(entries, { ...target, kind: null })?.item.kind).toBe('memory')
  })

  it('names nothing when the item is gone', () => {
    expect(
      resolvePhoneInboxTarget(entries, {
        hostId: null,
        itemId: 'gone',
        worktreeId: null,
        kind: null
      })
    ).toBeNull()
  })
})
