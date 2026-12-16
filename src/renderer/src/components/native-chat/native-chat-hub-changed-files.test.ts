import { describe, expect, it } from 'vitest'
import { nativeChatChangedFileAbsolutePath } from './native-chat-hub-changed-files'

describe('nativeChatChangedFileAbsolutePath', () => {
  it('keeps an absolute path and puts a relative one inside the workspace', () => {
    expect(nativeChatChangedFileAbsolutePath('/w/p/a.py', '/w/p')).toBe('/w/p/a.py')
    expect(nativeChatChangedFileAbsolutePath('src/a.py', '/w/p')).toBe('/w/p/src/a.py')
    expect(nativeChatChangedFileAbsolutePath('./src/a.py', '/w/p/')).toBe('/w/p/src/a.py')
    expect(nativeChatChangedFileAbsolutePath('C:\\work\\a.py', 'C:\\work')).toBe('C:\\work\\a.py')
    expect(nativeChatChangedFileAbsolutePath('src\\a.py', 'C:\\work')).toBe('C:\\work\\src\\a.py')
  })
})
