// Block reads of every open file on one server share a small window, so PDFs, previews and
// thumbnails together cannot fill that server's call queue, and a block still waiting when its
// reader gives up is never sent.

import { describe, expect, it, vi } from 'vitest'
import { runtimeFileBlockReader } from './runtime-file-range-client'
import { createRangedFile } from '../components/editor/ranged-file'
import {
  installRuntimeFileClientEnvironment,
  runtimeEnvironmentCall
} from './runtime-file-client-test-harness'

installRuntimeFileClientEnvironment()

const remoteArgs = (relativePath: string, environmentId = 'env-1') => ({
  target: { kind: 'environment' as const, environmentId },
  filePath: `/repo/${relativePath}`,
  relativePath,
  worktreeId: 'folder:workspace'
})

/** Answers chunk reads only when released, counting how many are out at once. */
function holdChunkReads() {
  const held: (() => void)[] = []
  const sent: string[] = []
  let out = 0
  let peak = 0
  runtimeEnvironmentCall.mockImplementation((args: { selector?: string; params?: unknown }) => {
    const { params } = args
    const path =
      params && typeof params === 'object' && 'relativePath' in params
        ? String(params.relativePath)
        : ''
    sent.push(`${args.selector}:${path}`)
    out += 1
    peak = Math.max(peak, out)
    return new Promise((resolve) =>
      held.push(() => {
        out -= 1
        resolve({
          id: 'chunk',
          ok: true,
          result: { contentBase64: 'YWJj', bytesRead: 3, eof: false },
          _meta: { runtimeId: 'remote-runtime' }
        })
      })
    )
  })
  return { held, sent, peak: () => peak }
}

async function settle(): Promise<void> {
  for (let index = 0; index < 20; index += 1) {
    await Promise.resolve()
  }
}

describe('block reads on one server', () => {
  it('keeps at most six out at once across every file, and each server has its own window', async () => {
    const reads = holdChunkReads()
    const files = ['a.pdf', 'b.pdf', 'c.png'].map((name) =>
      runtimeFileBlockReader(remoteArgs(name))
    )
    const pending = files.flatMap((reader) =>
      Array.from({ length: 4 }, (_, index) => reader.read(index * 3, 3))
    )
    const other = runtimeFileBlockReader(remoteArgs('d.pdf', 'env-2')).read(0, 3)
    await vi.waitFor(() => expect(reads.sent).toHaveLength(7))
    expect(reads.sent.filter((entry) => entry.startsWith('env-1')).length).toBe(6)
    expect(reads.sent).toContain('env-2:d.pdf')

    while (reads.held.length > 0) {
      reads.held.shift()?.()
      await settle()
    }
    await Promise.all([...pending, other])
    expect(reads.sent).toHaveLength(13)
    expect(reads.peak()).toBeLessThanOrEqual(7)
  })

  it('never sends a block still waiting when its file is given up on', async () => {
    const reads = holdChunkReads()
    // Six reads of another file hold the window.
    const busy = runtimeFileBlockReader(remoteArgs('busy.pdf'))
    const holding = Array.from({ length: 6 }, (_, index) => busy.read(index * 3, 3))
    await vi.waitFor(() => expect(reads.sent).toHaveLength(6))

    const reader = runtimeFileBlockReader(remoteArgs('closed.pdf'))
    const ranged = createRangedFile({
      size: 12,
      blockBytes: 3,
      concurrency: 4,
      readBlock: reader.read
    })
    ranged.fillInBackground()
    await settle()
    // The viewer closes before any of its blocks got a turn.
    ranged.abort()
    await expect(ranged.complete).rejects.toThrow('Ranged read aborted')

    while (reads.held.length > 0) {
      reads.held.shift()?.()
      await settle()
    }
    await Promise.all(holding)
    expect(reads.sent.some((entry) => entry.endsWith('closed.pdf'))).toBe(false)
  })
})
