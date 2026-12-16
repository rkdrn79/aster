import { afterEach, describe, expect, it } from 'vitest'
import { i18n } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'
import {
  createFixtureHosts,
  fixtureItem,
  FixtureRpcError,
  staleDecisionError
} from './phone-inbox-fixtures'
import {
  phoneInboxRequest,
  sendPhoneInboxAction,
  type PhoneInboxAction
} from './phone-inbox-decide'
import { RESEARCH_INBOX_ITEM_KINDS } from '../../../../shared/research/research-inbox'
import type { PhoneInboxEntry } from './phone-inbox-model'

const entryOf = (item = fixtureItem('proposal')): PhoneInboxEntry => ({
  hostId: 'vega',
  hostName: 'VEGA',
  item
})

describe('the call each answer makes', () => {
  it('decides a proposal bound to the hash the phone listed', () => {
    const item = fixtureItem('proposal')
    expect(
      phoneInboxRequest(item, { type: 'proposal', decision: 'approved', note: '  go ahead ' })
    ).toEqual({
      method: 'researchProposals.decide',
      params: {
        worktree: 'id:repo-1::/work/lora',
        experiment: 'lora-rank',
        id: 'proposal-3',
        decision: 'approved',
        note: 'go ahead',
        expectedHash: item.contentHash
      }
    })
  })

  it('decides a placement and a mirror through the same call, with an empty note as null', () => {
    for (const kind of ['placement', 'mirror'] as const) {
      const request = phoneInboxRequest(fixtureItem(kind), {
        type: 'proposal',
        decision: 'rejected',
        note: '  '
      })
      expect(request?.method).toBe('researchProposals.decide')
      expect(request?.params).toMatchObject({ decision: 'rejected', note: null })
    }
  })

  it('approves a plan by the revision the person read, not by a hash', () => {
    const request = phoneInboxRequest(fixtureItem('plan'), {
      type: 'plan-approve',
      input: { cuts: [], decisions: [] }
    })
    expect(request).toEqual({
      method: 'researchPlans.approve',
      params: {
        worktree: 'id:repo-1::/work/lora',
        plan: 'main-grid',
        revision: 2,
        cuts: [],
        decisions: []
      }
    })
    expect(request?.params).not.toHaveProperty('expectedHash')
  })

  it('decides a memory candidate with the closed reason code', () => {
    const item = fixtureItem('memory')
    expect(
      phoneInboxRequest(item, {
        type: 'memory',
        decision: 'deferred',
        reason: 'insufficient_evidence'
      })
    ).toEqual({
      method: 'researchMemory.decide',
      params: {
        worktree: 'id:repo-1::/work/lora',
        id: 'mem-7',
        decision: 'deferred',
        reason: 'insufficient_evidence',
        note: null,
        expectedHash: item.contentHash
      }
    })
  })

  it('decides a graph node by its graph and node ids', () => {
    const gate = fixtureItem('graph-node')
    expect(
      phoneInboxRequest(gate, { type: 'graph-node', decision: 'approved', note: 'ok' })
    ).toEqual({
      method: 'researchGraph.decide',
      params: {
        worktree: 'id:repo-1::/work/lora',
        id: 'sweep-a',
        node: 'review-gate',
        decision: 'approved',
        note: 'ok',
        expectedHash: gate.contentHash
      }
    })
  })

  it('refreshes a claim, confirms a skeleton and wakes a watch', () => {
    const claim = fixtureItem('claim-mismatch')
    expect(phoneInboxRequest(claim, { type: 'claim-refresh' })).toEqual({
      method: 'researchClaims.refresh',
      params: {
        worktree: 'id:repo-1::/work/lora',
        claim: 'claim-12',
        expectedHash: claim.contentHash
      }
    })
    const skeleton = fixtureItem('skeleton')
    expect(phoneInboxRequest(skeleton, { type: 'skeleton-confirm' })?.params).toEqual({
      worktree: 'id:repo-1::/work/lora',
      section: 'INTRO',
      expectedHash: skeleton.contentHash
    })
    expect(phoneInboxRequest(fixtureItem('watch-failure'), { type: 'watch-wake' })).toEqual({
      method: 'researchRun.watchWake',
      params: { id: 'w-9' }
    })
    const parked = fixtureItem('watch-parked')
    expect(phoneInboxRequest(parked, { type: 'watch-reopen' })).toEqual({
      method: 'researchRun.watchParked',
      params: {
        worktree: `id:${parked.worktreeId}`,
        owner: 'session-closed',
        action: 'reopen',
        expectedHash: parked.contentHash
      }
    })
    // A reopen never goes to a kind it does not fit.
    expect(phoneInboxRequest(fixtureItem('watch-failure'), { type: 'watch-reopen' })).toBeNull()
  })

  it('releases or cancels a held job by job id, bound to its hash', () => {
    const held = fixtureItem('held-job')
    expect(phoneInboxRequest(held, { type: 'held-release' })).toEqual({
      method: 'researchGpu.release',
      params: { jobId: '48213', expectedHash: held.contentHash }
    })
    expect(phoneInboxRequest(held, { type: 'held-cancel' })).toEqual({
      method: 'researchGpu.cancelHeld',
      params: { jobId: '48213', expectedHash: held.contentHash }
    })
  })

  it('dismisses any item by its id until its record changes', () => {
    for (const kind of RESEARCH_INBOX_ITEM_KINDS) {
      const item = fixtureItem(kind)
      expect(phoneInboxRequest(item, { type: 'dismiss' })).toEqual({
        method: 'researchInbox.dismiss',
        params: { worktree: 'id:repo-1::/work/lora', id: item.id, expectedHash: item.contentHash }
      })
    }
  })

  it('refuses an answer that belongs to another kind', () => {
    const wrong: [PhoneInboxAction, ReturnType<typeof fixtureItem>][] = [
      [{ type: 'memory', decision: 'approved', reason: null }, fixtureItem('proposal')],
      [{ type: 'skeleton-confirm' }, fixtureItem('graph-node')],
      // Why: a stuck graph step has no deciding call; its worker still runs, so it is not retried.
      [{ type: 'graph-node', decision: 'approved', note: null }, fixtureItem('graph-stuck')],
      [{ type: 'held-release' }, fixtureItem('memory')],
      [{ type: 'proposal', decision: 'approved', note: null }, fixtureItem('plan')]
    ]
    for (const [action, item] of wrong) {
      expect(phoneInboxRequest(item, action)).toBeNull()
    }
  })

  it('never computes a hash itself: every bound call carries exactly the listed one', () => {
    const item = fixtureItem('proposal', { contentHash: 'abcdef0123456789abcdef0123456789' })
    const request = phoneInboxRequest(item, { type: 'proposal', decision: 'approved', note: null })
    expect(request?.params.expectedHash).toBe('abcdef0123456789abcdef0123456789')
  })
})

describe('how a call ends', () => {
  it("sends the call to the item's own server", async () => {
    const api = createFixtureHosts({
      vega: { name: 'VEGA', handler: () => ({ proposal: { state: 'approved' } }) },
      beta: { name: 'Beta', handler: () => ({}) }
    })
    const outcome = await sendPhoneInboxAction(api, entryOf(), {
      type: 'proposal',
      decision: 'approved',
      note: null
    })
    expect(outcome).toEqual({ status: 'done', result: { proposal: { state: 'approved' } } })
    expect(api.calls.map((call) => call.hostId)).toEqual(['vega'])
  })

  it('calls a record that changed "stale", with nothing sent twice', async () => {
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: () => {
          throw staleDecisionError()
        }
      }
    })
    expect(
      await sendPhoneInboxAction(api, entryOf(), {
        type: 'proposal',
        decision: 'approved',
        note: null
      })
    ).toEqual({ status: 'stale' })
    expect(api.calls).toHaveLength(1)
  })

  it('tells a server that is not connected from one that refused', async () => {
    const api = createFixtureHosts({ vega: { name: 'VEGA', handler: () => ({}) } })
    api.setOffline('vega', true)
    expect(await sendPhoneInboxAction(api, entryOf(), { type: 'dismiss' })).toEqual({
      status: 'unreachable'
    })
    api.setOffline('vega', false)
    api.setHandler('vega', () => {
      throw new FixtureRpcError('forbidden', 'Not for phones')
    })
    expect(await sendPhoneInboxAction(api, entryOf(), { type: 'dismiss' })).toEqual({
      status: 'refused',
      message: 'Not for phones'
    })
  })

  it('tells an old server from a failure', async () => {
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: () => {
          throw new FixtureRpcError('method_not_found')
        }
      }
    })
    expect(await sendPhoneInboxAction(api, entryOf(), { type: 'dismiss' })).toEqual({
      status: 'old-server'
    })
  })

  it('sends nothing for an answer that does not fit the item', async () => {
    const api = createFixtureHosts({ vega: { name: 'VEGA', handler: () => ({}) } })
    const outcome = await sendPhoneInboxAction(api, entryOf(), { type: 'skeleton-confirm' })
    expect(outcome).toEqual({
      status: 'refused',
      message: 'This answer does not fit this item.'
    })
    expect(api.calls).toHaveLength(0)
  })

  describe('in Korean', () => {
    afterEach(() => i18n.changeLanguage('en'))

    it('says an answer that does not fit the item in Korean', async () => {
      i18n.addResourceBundle('ko', 'translation', ko, true, true)
      await i18n.changeLanguage('ko')
      const api = createFixtureHosts({ vega: { name: 'VEGA', handler: () => ({}) } })
      const outcome = await sendPhoneInboxAction(api, entryOf(), { type: 'skeleton-confirm' })
      expect(outcome).toEqual({ status: 'refused', message: '이 답은 이 항목에 맞지 않아요.' })
    })
  })
})
