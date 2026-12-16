import { describe, expect, it } from 'vitest'
import { chatDeepLink, chatDeepLinkFromArguments, parseChatDeepLink } from './chat-share-link'

const LINK = {
  hostId: 'runtime:env-1',
  workspaceId: 'repo-1::/home/me/Protein folding',
  sessionId: 'session-9'
}

describe('chat deep links', () => {
  it('writes one encoded segment per part and reads them back', () => {
    const href = chatDeepLink(LINK)
    expect(href).toBe(
      'aster://chat/runtime%3Aenv-1/repo-1%3A%3A%2Fhome%2Fme%2FProtein%20folding/session-9'
    )
    expect(parseChatDeepLink(href)).toEqual(LINK)
  })

  it('reads the local host and the pre-rebrand scheme', () => {
    expect(parseChatDeepLink('aster://chat/local/repo-1/abc')).toEqual({
      hostId: 'local',
      workspaceId: 'repo-1',
      sessionId: 'abc'
    })
    expect(parseChatDeepLink('orca://chat/local/repo-1/abc/')?.sessionId).toBe('abc')
    expect(parseChatDeepLink('  ASTER://chat/local/repo-1/abc?x=1  ')?.sessionId).toBe('abc')
  })

  it('refuses links that are not exactly host, workspace and chat', () => {
    expect(parseChatDeepLink(null)).toBeNull()
    expect(parseChatDeepLink('aster://chat/local/repo-1')).toBeNull()
    expect(parseChatDeepLink('aster://chat/local/repo-1/abc/extra')).toBeNull()
    expect(parseChatDeepLink('aster://chat//repo-1/abc')).toBeNull()
    expect(parseChatDeepLink('aster://chat/local/%20/abc')).toBeNull()
    expect(parseChatDeepLink('aster://chat/local/repo-1/%E0%A4%A')).toBeNull()
    expect(parseChatDeepLink('aster://chat/local/repo-1/a%00b')).toBeNull()
    expect(parseChatDeepLink('aster://panel/runs/x/y')).toBeNull()
    expect(parseChatDeepLink('aster://skills/share/abc')).toBeNull()
    expect(parseChatDeepLink('https://chat/local/repo-1/abc')).toBeNull()
    expect(parseChatDeepLink(`aster://chat/local/repo-1/${'a'.repeat(2000)}`)).toBeNull()
  })

  it('finds a chat link among launch arguments', () => {
    expect(chatDeepLinkFromArguments(['aster', '--flag', chatDeepLink(LINK)])).toEqual(LINK)
    expect(chatDeepLinkFromArguments(['aster', 'aster://skills/share/abc'])).toBeNull()
  })
})
