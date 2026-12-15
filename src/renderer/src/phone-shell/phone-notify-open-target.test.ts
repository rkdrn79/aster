import { describe, expect, it } from 'vitest'
import {
  parsePhoneNotifyLaunch,
  parsePhoneNotifyMessage,
  parsePhoneNotifyOpenTarget,
  routePhoneNotifyTap,
  type PhoneNotifyTap
} from './phone-notify-open-target'

describe('reading a push target', () => {
  it('keeps the session and Run targets the host already sends', () => {
    expect(parsePhoneNotifyOpenTarget({ kind: 'session', worktreeId: 'w' })).toEqual({
      kind: 'session',
      worktreeId: 'w'
    })
    expect(
      parsePhoneNotifyOpenTarget({
        kind: 'run',
        worktreeId: 'w',
        experiment: 'lora',
        run: 'run-4',
        title: 'Rank 16'
      })
    ).toEqual({ kind: 'run', worktreeId: 'w', experiment: 'lora', run: 'run-4', title: 'Rank 16' })
  })

  it('reads the inbox target C pushes, with and without an item', () => {
    expect(
      parsePhoneNotifyOpenTarget({ kind: 'inbox', worktreeId: 'w', item: 'proposal:w:lora:3' })
    ).toEqual({ kind: 'inbox', worktreeId: 'w', item: 'proposal:w:lora:3' })
    expect(parsePhoneNotifyOpenTarget({ kind: 'inbox', worktreeId: 'w' })).toEqual({
      kind: 'inbox',
      worktreeId: 'w',
      item: null
    })
    expect(parsePhoneNotifyOpenTarget({ kind: 'inbox', worktreeId: 'w', item: '' })).toEqual({
      kind: 'inbox',
      worktreeId: 'w',
      item: null
    })
  })

  it('ignores fields it does not know', () => {
    expect(
      parsePhoneNotifyOpenTarget({
        kind: 'inbox',
        worktreeId: 'w',
        item: 'i',
        urgency: 'high',
        v: 9
      })
    ).toEqual({ kind: 'inbox', worktreeId: 'w', item: 'i' })
  })

  it('opens the project inbox for a kind it does not know instead of nothing', () => {
    expect(parsePhoneNotifyOpenTarget({ kind: 'watch', worktreeId: 'w', item: 'x' })).toEqual({
      kind: 'inbox',
      worktreeId: 'w',
      item: null
    })
  })

  it('opens the project inbox for a Run target that lost its Run', () => {
    expect(
      parsePhoneNotifyOpenTarget({ kind: 'run', worktreeId: 'w', experiment: 'lora' })
    ).toEqual({
      kind: 'inbox',
      worktreeId: 'w',
      item: null
    })
  })

  it('tolerates a Run target with no title', () => {
    expect(
      parsePhoneNotifyOpenTarget({ kind: 'run', worktreeId: 'w', experiment: 'e', run: 'r' })
    ).toMatchObject({ kind: 'run', title: '' })
  })

  it('returns null, never throws, when nothing names a project', () => {
    for (const value of [
      null,
      undefined,
      3,
      'inbox',
      [],
      {},
      { kind: 'inbox' },
      { worktreeId: '' }
    ]) {
      expect(parsePhoneNotifyOpenTarget(value)).toBeNull()
    }
  })
})

describe('the two ways a tap reaches the page', () => {
  const inbox = { kind: 'inbox', worktreeId: 'w', item: 'i' }

  it('reads the service worker message with the scope that showed the push', () => {
    expect(
      parsePhoneNotifyMessage({
        type: 'aster-notify-open',
        target: inbox,
        scope: 'https://x/app/push/web-a/'
      })
    ).toEqual({ target: { ...inbox }, scope: 'https://x/app/push/web-a/' })
  })

  it('reads a message from an older worker that sends no scope', () => {
    expect(parsePhoneNotifyMessage({ type: 'aster-notify-open', target: inbox })).toEqual({
      target: inbox,
      scope: null
    })
  })

  it('ignores other messages and targets with nothing to open', () => {
    expect(parsePhoneNotifyMessage({ type: 'something-else', target: inbox })).toBeNull()
    expect(parsePhoneNotifyMessage({ type: 'aster-notify-open', target: {} })).toBeNull()
    expect(parsePhoneNotifyMessage('text')).toBeNull()
  })

  it('reads the cold-start address', () => {
    const search = `?notify=${encodeURIComponent(JSON.stringify(inbox))}&pushScope=${encodeURIComponent('https://x/app/push/web-a/')}`
    expect(parsePhoneNotifyLaunch(search)).toEqual({
      target: inbox,
      scope: 'https://x/app/push/web-a/'
    })
    expect(parsePhoneNotifyLaunch('')).toBeNull()
    expect(parsePhoneNotifyLaunch('?notify=%7Bnot-json')).toBeNull()
  })
})

describe('where a tap goes', () => {
  const tap = (target: PhoneNotifyTap['target']): PhoneNotifyTap => ({ target, scope: null })
  const inbox = { kind: 'inbox', worktreeId: 'w', item: 'i' } as const
  const run = { kind: 'run', worktreeId: 'w', experiment: 'e', run: 'r', title: 't' } as const

  it('opens an inbox item on the server that sent it, active or not', () => {
    expect(routePhoneNotifyTap(tap(inbox), 'beta', 'vega')).toEqual({
      kind: 'inbox',
      hostId: 'beta',
      worktreeId: 'w',
      item: 'i'
    })
    expect(routePhoneNotifyTap(tap(inbox), null, 'vega')).toMatchObject({ hostId: null })
  })

  it('switches to the sending server for a Run or session, which live in the app', () => {
    expect(routePhoneNotifyTap(tap(run), 'beta', 'vega')).toEqual({
      kind: 'switch-server',
      hostId: 'beta'
    })
    expect(routePhoneNotifyTap(tap({ kind: 'session', worktreeId: 'w' }), 'beta', 'vega')).toEqual({
      kind: 'switch-server',
      hostId: 'beta'
    })
  })

  it('opens a Run or session in place when the sender is the active server or unknown', () => {
    expect(routePhoneNotifyTap(tap(run), 'vega', 'vega')).toEqual({ kind: 'run', target: run })
    expect(routePhoneNotifyTap(tap(run), null, 'vega')).toEqual({ kind: 'run', target: run })
    expect(routePhoneNotifyTap(tap({ kind: 'session', worktreeId: 'w' }), null, null).kind).toBe(
      'session'
    )
  })
})
