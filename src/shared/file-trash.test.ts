import { describe, expect, it } from 'vitest'
import {
  PROJECT_TRASH_KEEP_MS,
  isProjectTrashPath,
  parseProjectTrashStamp,
  projectTrashStamp
} from './file-trash'

describe('project trash names', () => {
  it('round-trips a time through the folder name', () => {
    const at = new Date('2026-12-16T01:31:05.123Z')
    expect(projectTrashStamp(at)).toBe('2026-12-16T01-31-05-123Z')
    expect(parseProjectTrashStamp('2026-12-16T01-31-05-123Z')?.getTime()).toBe(at.getTime())
    expect(parseProjectTrashStamp('2026-12-16T01-31-05-123Z-2')?.getTime()).toBe(at.getTime())
  })

  it('does not read a folder that is not a stamp', () => {
    expect(parseProjectTrashStamp('notes')).toBeNull()
    expect(parseProjectTrashStamp('2026-13-45T99-99-99-999Z')).toBeNull()
  })

  it('keeps a week', () => {
    expect(PROJECT_TRASH_KEEP_MS).toBe(7 * 24 * 3600 * 1000)
  })

  it('treats the trash and what holds it as not trashable', () => {
    expect(isProjectTrashPath('.aster/local/trash/2026-12-16T01-31-05-123Z/a.txt')).toBe(true)
    expect(isProjectTrashPath('.aster/local/trash')).toBe(true)
    expect(isProjectTrashPath('.aster/local')).toBe(true)
    expect(isProjectTrashPath('.aster')).toBe(true)
    expect(isProjectTrashPath('.aster/findings/f1.md')).toBe(false)
    expect(isProjectTrashPath('src/.aster/local/trash/x')).toBe(false)
  })
})
