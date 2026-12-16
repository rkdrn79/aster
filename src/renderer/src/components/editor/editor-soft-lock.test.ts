import { beforeEach, describe, expect, it } from 'vitest'
import {
  allowLargeEditorFile,
  forgetLargeEditorFile,
  isLargeEditorFileAllowed,
  noteLargeEditorFileLoaded,
  softLockReason,
  unlockEditorFile
} from './editor-soft-lock'

const file = (relativePath: string, id = relativePath, mode: 'edit' | 'diff' = 'edit') => ({
  id,
  mode,
  relativePath,
  filePath: `/repo/${relativePath}`
})

describe('soft lock', () => {
  beforeEach(() => {
    forgetLargeEditorFile('big.log')
  })

  it('locks a generated file, names why, and lets Edit anyway lift it for that file only', () => {
    expect(softLockReason(file('paper/build/main.log'))).toEqual({
      kind: 'generated',
      generated: 'paper-build'
    })
    unlockEditorFile('paper/build/main.log')
    expect(softLockReason(file('paper/build/main.log'))).toBeNull()
    expect(softLockReason(file('paper/build/other.log'))).not.toBeNull()
  })

  it('leaves files a person writes, diffs, and files outside the project alone', () => {
    expect(softLockReason(file('paper/main.tex'))).toBeNull()
    expect(softLockReason(file('paper/build/main.log', 'diff-1', 'diff'))).toBeNull()
    expect(
      softLockReason({
        id: '/elsewhere/paper/build/x.log',
        mode: 'edit',
        relativePath: '/elsewhere/paper/build/x.log',
        filePath: '/elsewhere/paper/build/x.log'
      })
    ).toBeNull()
  })

  it('locks a large file once it is loaded past the guard, until Edit anyway', () => {
    expect(isLargeEditorFileAllowed('big.log')).toBe(false)
    allowLargeEditorFile('big.log')
    expect(isLargeEditorFileAllowed('big.log')).toBe(true)
    noteLargeEditorFileLoaded('big.log', 12_000_000)
    expect(softLockReason(file('big.log'))).toEqual({ kind: 'large', size: 12_000_000 })
    unlockEditorFile('big.log')
    expect(softLockReason(file('big.log'))).toBeNull()
  })
})
