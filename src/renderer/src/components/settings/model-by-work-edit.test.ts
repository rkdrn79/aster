import { describe, expect, it } from 'vitest'
import { defaultChain } from '../../../../shared/model-work-categories'
import {
  applyChainEdit,
  chainSummary,
  effectiveChain,
  resetRow,
  rowIsCustom
} from './model-by-work-edit'

describe('editing a row of Model by work', () => {
  it('starts from the default chain and stores only what differs from it', () => {
    const changed = applyChainEdit(undefined, 'writing', 'claude', { kind: 'remove', index: 1 })
    expect(changed).toEqual({ writing: { claude: [{ model: 'fable', effort: 'high' }] } })
    // Putting it back to the default stores nothing, so the row follows Aster's updates again.
    const restored = applyChainEdit(changed, 'writing', 'claude', { kind: 'add', model: 'opus' })
    expect(restored).toEqual({
      writing: { claude: [{ model: 'fable', effort: 'high' }, { model: 'opus' }] }
    })
    expect(
      applyChainEdit(restored, 'writing', 'claude', { kind: 'effort', index: 1, effort: 'high' })
    ).toEqual({})
  })

  it('moves entries, and ignores a move off either end', () => {
    const moved = applyChainEdit(undefined, 'writing', 'claude', { kind: 'move', index: 0, by: 1 })
    expect(effectiveChain(moved, 'writing', 'claude').chain.map((entry) => entry.model)).toEqual([
      'opus',
      'fable'
    ])
    expect(
      applyChainEdit(undefined, 'writing', 'claude', { kind: 'move', index: 0, by: -1 })
    ).toEqual({})
  })

  it('drops an effort the new model does not take, and a repeated model', () => {
    const toHaiku = applyChainEdit(undefined, 'writing', 'claude', {
      kind: 'model',
      index: 0,
      model: 'haiku'
    })
    expect(effectiveChain(toHaiku, 'writing', 'claude').chain[0]).toEqual({ model: 'haiku' })
    const repeated = applyChainEdit(undefined, 'writing', 'claude', { kind: 'add', model: 'fable' })
    expect(repeated).toEqual({})
  })

  it('stops at eight entries', () => {
    let settings = applyChainEdit(undefined, 'writing', 'codex', { kind: 'add', model: 'm-0' })
    for (let index = 1; index < 12; index += 1) {
      settings = applyChainEdit(settings, 'writing', 'codex', {
        kind: 'add',
        model: `m-${String(index)}`
      })
    }
    expect(effectiveChain(settings, 'writing', 'codex').chain).toHaveLength(8)
  })

  it('removing every model returns the row to its default', () => {
    let settings = applyChainEdit(undefined, 'quick-edit', 'claude', { kind: 'add', model: 'opus' })
    expect(rowIsCustom(settings, 'quick-edit')).toBe(true)
    for (let count = 0; count < 5; count += 1) {
      settings = applyChainEdit(settings, 'quick-edit', 'claude', { kind: 'remove', index: 0 })
    }
    expect(effectiveChain(settings, 'quick-edit', 'claude')).toEqual({
      chain: defaultChain('quick-edit', 'claude'),
      custom: false
    })
  })

  it('resets one provider or the whole row', () => {
    let settings = applyChainEdit(undefined, 'writing', 'claude', { kind: 'remove', index: 0 })
    settings = applyChainEdit(settings, 'writing', 'codex', { kind: 'remove', index: 0 })
    expect(applyChainEdit(settings, 'writing', 'claude', { kind: 'reset' })).toHaveProperty(
      'writing.codex'
    )
    expect(resetRow(settings, 'writing')).toEqual({})
  })

  it('reads a chain as one line', () => {
    expect(chainSummary(defaultChain('writing', 'claude'))).toBe('fable (high) › opus')
  })
})
