import { describe, expect, it } from 'vitest'
import { emptyOrcadActivationRecord } from '../activation/orcad-activation-record'
import {
  admitOrcadRecordForIntent,
  orcadUpdateSkipRefusal,
  planOrcadUpdateForIntent
} from './orcad-managed-update-decision'
import { PRODUCT_NAME } from '../../../shared/product-brand'

const rolledBack = {
  ...emptyOrcadActivationRecord(),
  active: '1.4.0+aa',
  activeAppVersion: '1.4.0',
  rolledBackFrom: '1.5.0+ab'
}
const newer = { ...emptyOrcadActivationRecord(), active: '2.0.0+cd', activeAppVersion: '2.0.0' }
const input = { candidateVersion: '1.5.0+ab', appVersion: '1.5.0', failedBefore: true }

describe('the three update intents', () => {
  it('skips a build this host refused on a connect only', () => {
    expect(planOrcadUpdateForIntent('connect', { ...input, record: rolledBack })).toEqual({
      action: 'skip',
      reason: 'rolled-back'
    })
    expect(planOrcadUpdateForIntent('update', { ...input, record: rolledBack })).toEqual({
      action: 'update'
    })
    expect(planOrcadUpdateForIntent('force', { ...input, record: rolledBack })).toEqual({
      action: 'update'
    })
  })

  it('keeps a newer host on Update, and lifts it only on Force', () => {
    expect(planOrcadUpdateForIntent('update', { ...input, record: newer })).toEqual({
      action: 'skip',
      reason: 'host-newer'
    })
    expect(admitOrcadRecordForIntent('update', '1.5.0')(newer, '1.5.0+ab')).toMatch(
      new RegExp(`${PRODUCT_NAME} 2\\.0\\.0 last ran`)
    )
    expect(admitOrcadRecordForIntent('force', '1.5.0')(newer, '1.5.0+ab')).toBeNull()
    expect(admitOrcadRecordForIntent('update', '1.5.0')(rolledBack, '1.5.0+ab')).toBeNull()
  })
})

describe('the same server code under another build', () => {
  const SAME = 'a'.repeat(64)
  const OTHER = 'b'.repeat(64)
  const running = { ...emptyOrcadActivationRecord(), active: '0.1.0+aa', activeAppVersion: '1.4.8' }
  const desktop = { candidateVersion: '0.1.0+bb', appVersion: '1.4.9', failedBefore: false }

  it('skips a connect when the active slot runs the same code: no restart, nothing deferred', () => {
    expect(
      planOrcadUpdateForIntent('connect', {
        ...desktop,
        record: running,
        fingerprints: { active: SAME, candidate: SAME }
      })
    ).toEqual({ action: 'skip', reason: 'same-code' })
  })

  it('updates when the code differs, or when the host has no fingerprint (1.4.7 and older)', () => {
    for (const fingerprints of [
      { active: OTHER, candidate: SAME },
      { active: null, candidate: SAME },
      { active: null, candidate: null },
      undefined
    ]) {
      expect(
        planOrcadUpdateForIntent('connect', { ...desktop, record: running, fingerprints })
      ).toEqual({ action: 'update' })
    }
  })

  it('still starts a stopped host, whose record names no active build', () => {
    const stopped = { ...running, active: null, previous: '0.1.0+aa' }
    expect(
      planOrcadUpdateForIntent('connect', {
        ...desktop,
        record: stopped,
        fingerprints: { active: SAME, candidate: SAME }
      })
    ).toEqual({ action: 'update' })
  })

  it('lets Update now and environment update force it anyway', () => {
    const same = { ...desktop, record: running, fingerprints: { active: SAME, candidate: SAME } }
    expect(planOrcadUpdateForIntent('update', same)).toEqual({ action: 'update' })
    expect(planOrcadUpdateForIntent('force', same)).toEqual({ action: 'update' })
  })

  it('never reads as a fenced refusal', () => {
    expect(
      orcadUpdateSkipRefusal({ action: 'skip', reason: 'same-code' }, running, '0.1.0+bb', '1.4.9')
    ).toBeNull()
  })
})
