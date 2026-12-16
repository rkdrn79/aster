import { describe, expect, it } from 'vitest'
import { LARGE_FILE_ASK_BYTES, LARGE_FILE_REFUSE_BYTES, largeFileInfo } from './large-file-guard'

describe('largeFileInfo', () => {
  it('opens a file under the guard as usual', () => {
    expect(largeFileInfo(LARGE_FILE_ASK_BYTES - 1, false)).toBeNull()
  })

  it('asks before a big file, and reads it once the person says so', () => {
    expect(largeFileInfo(LARGE_FILE_ASK_BYTES, false)).toEqual({
      size: LARGE_FILE_ASK_BYTES,
      state: 'ask'
    })
    expect(largeFileInfo(LARGE_FILE_ASK_BYTES + 1, true)?.state).toBe('allowed')
  })

  it('refuses a huge file even when allowed', () => {
    expect(largeFileInfo(LARGE_FILE_REFUSE_BYTES, true)?.state).toBe('refused')
  })
})
