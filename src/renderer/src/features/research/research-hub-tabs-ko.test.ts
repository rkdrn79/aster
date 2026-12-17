import { describe, expect, it } from 'vitest'
import en from '@/i18n/locales/en.json'
import ko from '@/i18n/locales/ko.json'

// 1.4.2's tab, "+" menu and Closed strings in Korean: polite 해요체, "Terminal" and agent names as
// they are, every English key matched.

function pick(catalog: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (node, part) => (node && typeof node === 'object' ? Reflect.get(node, part) : undefined),
      catalog
    )
}

const KEYS = [
  'research.hub.tabs.label',
  'research.hub.tabs.moreLabel',
  'research.hub.tabs.closed',
  'research.hub.tabs.closedMany',
  'research.hub.tabs.closeFailed',
  'research.hub.tabs.closeChat',
  'research.hub.tabs.closeTerminal',
  'research.hub.tabs.closeOtherChats',
  'research.hub.tabs.closeChatHint',
  'research.hub.tabs.closeTerminalHint',
  'research.hub.tabs.closeTabHint',
  'research.hub.tabs.movedToClosed',
  'research.hub.closed.gone',
  'research.hub.closed.cannotOpen',
  'research.hub.closed.unavailable',
  'research.hub.newTab',
  'research.hub.newMenu.chat',
  'research.hub.newMenu.default',
  'research.hub.newMenu.terminal',
  'research.hub.terminalFailed',
  'research.tree.closedChats',
  'research.tree.closedChat',
  'research.tree.closedChatsCount',
  'research.tree.reopenChat'
]

describe('1.4.2 tab strings in Korean', () => {
  it('has every English string in Korean', () => {
    for (const key of KEYS) {
      expect(typeof pick(en, key), key).toBe('string')
      expect(typeof pick(ko, key), key).toBe('string')
    }
  })

  it('speaks in 해요체, never 합니다체', () => {
    for (const key of KEYS) {
      expect(String(pick(ko, key)), key).not.toMatch(/(습니다|합니다|됩니다|입니다)/)
    }
    expect(pick(ko, 'research.hub.tabs.closed')).toBe('“{{title}}” 대화를 닫았어요')
    expect(pick(ko, 'research.hub.tabs.closeChatHint')).toMatch(/요\.?$/)
  })

  it("says the hub's empty state, the terminal stop confirm and reopen errors in 해요체 too", () => {
    for (const key of [
      'research.hub.noChat',
      'research.hub.emptyHint',
      'auto.components.terminal.pane.CloseTerminalDialog.stop_command_description',
      'auto.lib.activateAiVaultStructuredSession.unavailable',
      'auto.lib.activateAiVaultStructuredSession.gone',
      'auto.lib.activateAiVaultStructuredSession.hostCannotOpen'
    ]) {
      const text = String(pick(ko, key))
      expect(text, key).not.toMatch(/(습니다|합니다|됩니다|입니다|하세요)/)
      expect(text, key).toMatch(/요\.?$/)
    }
  })

  it('keeps Terminal in English and the placeholders intact', () => {
    expect(pick(ko, 'research.hub.newMenu.terminal')).toBe('Terminal')
    expect(pick(ko, 'research.hub.tabs.closeTerminal')).toContain('Terminal')
    expect(pick(ko, 'research.hub.terminalFailed')).toContain('Terminal')
    for (const key of KEYS) {
      const placeholders = (text: unknown) =>
        String(text)
          .match(/{{\w+}}/g)
          ?.toSorted() ?? []
      expect(placeholders(pick(ko, key)), key).toEqual(placeholders(pick(en, key)))
    }
  })
})
