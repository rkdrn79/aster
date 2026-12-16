import { describe, expect, it, vi } from 'vitest'
import type * as RemoteRuntimePtyIdModule from '../../../../shared/remote-runtime-pty-id'

vi.mock('@/i18n/i18n', () => ({
  translate: (_key: string, fallback: string, values?: Record<string, string>) =>
    fallback.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => values?.[name] ?? '')
}))
vi.mock('../../../../shared/remote-runtime-pty-id', async (importOriginal) => ({
  ...(await importOriginal<typeof RemoteRuntimePtyIdModule>()),
  isRemoteRuntimePtyId: () => false
}))

import { nativeChatComposerPlaceholder } from './native-chat-composer-target'

describe("the composer's placeholder", () => {
  it('says a message runs after the stop while the chat reads Stopping', () => {
    expect(nativeChatComposerPlaceholder(true, true, 'queue')).toBe(
      'Queue a message to run after the stop'
    )
    // Where the host does not queue sends, it holds the message until the stop lands.
    expect(nativeChatComposerPlaceholder(true, true, 'send')).toBe(
      'Send a message to run after the stop'
    )
  })

  it('reads as usual otherwise', () => {
    expect(nativeChatComposerPlaceholder(true, true)).toBe(
      'Message the agent, @ for files and Experiments, / for commands'
    )
  })

  it('says Enter steers while the agent works, with the key that queues instead', () => {
    expect(
      nativeChatComposerPlaceholder(true, true, undefined, { send: 'steer-or-queue', mac: true })
    ).toBe('Steer the agent while it works, or press ⌥↩ to queue for after this turn')
    expect(
      nativeChatComposerPlaceholder(true, true, undefined, { send: 'steer-or-queue', mac: false })
    ).toBe('Steer the agent while it works, or press Alt+Enter to queue for after this turn')
    // A host with no queue: the key would do nothing, so it is not named.
    expect(nativeChatComposerPlaceholder(true, true, undefined, { send: 'steer', mac: true })).toBe(
      'Steer the agent while it works'
    )
    expect(nativeChatComposerPlaceholder(true, true, undefined, { send: 'queue', mac: true })).toBe(
      'Queue a message for after this turn'
    )
    // A Stop being made says what happens after it, whatever Enter would do otherwise.
    expect(nativeChatComposerPlaceholder(true, true, 'queue', { send: 'steer', mac: true })).toBe(
      'Queue a message to run after the stop'
    )
  })

  // A held input or a lost terminal says why first: nothing can be queued from here then.
  it('keeps the reasons nothing can be sent ahead of it', () => {
    expect(nativeChatComposerPlaceholder(true, false, 'queue')).toBe(
      'Input is held by another device.'
    )
  })
})
