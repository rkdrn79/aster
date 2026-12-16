import { beforeEach, describe, expect, it, vi } from 'vitest'

const read = vi.hoisted(() => vi.fn())
const write = vi.hoisted(() => vi.fn())
vi.mock('@/runtime/runtime-file-read-client', () => ({ readRuntimeFileContent: read }))
vi.mock('@/runtime/runtime-file-mutation-client', () => ({ writeRuntimeFile: write }))

import { discardCanBeUndone, readDiscardSnapshot, restoreDiscardSnapshot } from './discard-undo'

const file = {
  target: { kind: 'local' } as const,
  worktreeId: 'wt',
  worktreePath: '/repo',
  relativePath: 'src/a.py'
}

beforeEach(() => {
  read.mockReset()
  write.mockReset()
})

describe('discardCanBeUndone', () => {
  it('is only for edits to a tracked file, never for deletions or new files', () => {
    expect(discardCanBeUndone({ area: 'unstaged', status: 'modified' })).toBe(true)
    expect(discardCanBeUndone({ area: 'staged', status: 'modified' })).toBe(false)
    expect(discardCanBeUndone({ area: 'untracked', status: 'untracked' })).toBe(false)
    expect(discardCanBeUndone({ area: 'unstaged', status: 'deleted' })).toBe(false)
  })
})

describe('readDiscardSnapshot', () => {
  it('reads a text file', async () => {
    read.mockResolvedValue({ isBinary: false, content: 'edited' })
    expect(await readDiscardSnapshot(file)).toBe('edited')
    expect(read).toHaveBeenCalledWith(
      expect.objectContaining({ filePath: '/repo/src/a.py', relativePath: 'src/a.py' })
    )
  })

  it('gives no snapshot for a binary, a huge or an unreadable file', async () => {
    read.mockResolvedValueOnce({ isBinary: true, content: '' })
    expect(await readDiscardSnapshot(file)).toBeNull()
    read.mockResolvedValueOnce({ isBinary: false, content: 'x'.repeat(1_000_001) })
    expect(await readDiscardSnapshot(file)).toBeNull()
    read.mockRejectedValueOnce(new Error('gone'))
    expect(await readDiscardSnapshot(file)).toBeNull()
  })
})

describe('restoreDiscardSnapshot', () => {
  it('writes the edits back while the file still holds what the discard left', async () => {
    read.mockResolvedValue({ isBinary: false, content: 'committed' })
    write.mockResolvedValue({ ok: true })
    expect(await restoreDiscardSnapshot(file, 'edited', 'committed')).toBe('restored')
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({ worktreeId: 'wt' }),
      '/repo/src/a.py',
      'edited'
    )
  })

  it('leaves the file alone when someone changed it after the discard', async () => {
    read.mockResolvedValue({ isBinary: false, content: 'edited again by an agent' })
    expect(await restoreDiscardSnapshot(file, 'edited', 'committed')).toBe('changed')
    expect(write).not.toHaveBeenCalled()
  })
})
