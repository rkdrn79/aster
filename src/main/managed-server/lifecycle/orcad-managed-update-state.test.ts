import { describe, expect, it } from 'vitest'
import { managedOrcadUpdateState } from './orcad-managed-update-state'

describe("a managed server's update line", () => {
  const bundled = '0.1.0+new'

  it('tells same code apart from an available update', () => {
    expect(managedOrcadUpdateState({ action: 'skip', reason: 'same-code' }, bundled)).toEqual({
      state: 'same-code',
      bundledVersion: bundled
    })
    expect(managedOrcadUpdateState({ action: 'update' }, bundled)).toEqual({
      state: 'available',
      bundledVersion: bundled
    })
    expect(managedOrcadUpdateState({ action: 'skip', reason: 'current' }, bundled)).toEqual({
      state: 'current',
      bundledVersion: bundled
    })
  })

  it('names why a held build waits, and says nothing without a build to compare', () => {
    expect(managedOrcadUpdateState({ action: 'skip', reason: 'rolled-back' }, bundled)).toEqual({
      state: 'held',
      bundledVersion: bundled,
      reason: 'this server was rolled back from it'
    })
    expect(managedOrcadUpdateState({ action: 'skip', reason: 'no-template' }, null)).toBeNull()
  })
})
