import { describe, expect, it, vi } from 'vitest'
import {
  createRemoteMediaReadLimiter,
  openRemoteMediaReader,
  RemoteMediaBusyError,
  type RemoteMediaAddress,
  type RemoteMediaTransport
} from './remote-media-reader'

const address: RemoteMediaAddress = {
  environmentId: 'env-1',
  worktree: 'id:wt-1',
  relativePath: 'clip.mp4'
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('remote media read limiter', () => {
  it('runs at most `limit` tasks at once and starts waiters in order', async () => {
    const limiter = createRemoteMediaReadLimiter(2)
    const gates = [deferred(), deferred(), deferred()]
    const started: number[] = []
    const runs = gates.map((gate, index) =>
      limiter.run(async () => {
        started.push(index)
        await gate.promise
        return index
      })
    )
    await Promise.resolve()
    await Promise.resolve()
    expect(started).toEqual([0, 1])
    gates[0].resolve()
    await expect(runs[0]).resolves.toBe(0)
    await Promise.resolve()
    expect(started).toEqual([0, 1, 2])
    gates[1].resolve()
    gates[2].resolve()
    await expect(Promise.all(runs)).resolves.toEqual([0, 1, 2])
  })

  it('frees the slot when a task fails', async () => {
    const limiter = createRemoteMediaReadLimiter(1)
    await expect(
      limiter.run(async () => {
        throw new Error('boom')
      })
    ).rejects.toThrow('boom')
    await expect(limiter.run(async () => 'next')).resolves.toBe('next')
  })

  it('drops a waiter whose request was cancelled, without running it', async () => {
    const limiter = createRemoteMediaReadLimiter(1)
    const gate = deferred()
    const running = limiter.run(() => gate.promise)
    const cancel = new AbortController()
    const task = vi.fn(async () => 'never')
    const waiting = limiter.run(task, cancel.signal)
    cancel.abort()
    await expect(waiting).rejects.toThrow('cancelled')
    gate.resolve()
    await running
    expect(task).not.toHaveBeenCalled()
    await expect(limiter.run(async () => 'ok')).resolves.toBe('ok')
  })

  it('refuses new waiters once the queue is full', async () => {
    const limiter = createRemoteMediaReadLimiter(1, 1)
    const gate = deferred()
    const running = limiter.run(() => gate.promise)
    const queued = limiter.run(async () => 'queued')
    await expect(limiter.run(async () => 'overflow')).rejects.toBeInstanceOf(RemoteMediaBusyError)
    gate.resolve()
    await running
    await expect(queued).resolves.toBe('queued')
  })
})

describe('remote media reader', () => {
  it('stats once, then reads chunks no larger than the range cap', async () => {
    const transport = vi.fn<RemoteMediaTransport>(async (_address, method, params) =>
      method === 'files.stat'
        ? { size: 1_000_000, isDirectory: false }
        : {
            contentBase64: Buffer.alloc(Number(params.length), 1).toString('base64'),
            bytesRead: Number(params.length),
            eof: false
          }
    )
    const reader = await openRemoteMediaReader(address, transport, createRemoteMediaReadLimiter())
    expect(reader.size).toBe(1_000_000)
    const bytes = await reader.read(0, 10_000_000)
    expect(bytes.byteLength).toBe(256 * 1024)
    expect(transport).toHaveBeenLastCalledWith(address, 'files.readChunk', {
      worktree: 'id:wt-1',
      relativePath: 'clip.mp4',
      offset: 0,
      length: 256 * 1024
    })
  })

  it('refuses a directory, a missing size and a chunk longer than asked', async () => {
    await expect(
      openRemoteMediaReader(address, async () => ({ size: 0, isDirectory: true }))
    ).rejects.toThrow('not a regular file')
    await expect(
      openRemoteMediaReader(address, async () => ({ isDirectory: false }))
    ).rejects.toThrow('not a regular file')
    await expect(
      openRemoteMediaReader(address, async () => ({ size: -1, isDirectory: false }))
    ).rejects.toThrow('Invalid media file size')
    const reader = await openRemoteMediaReader(address, async (_address, method) =>
      method === 'files.stat'
        ? { size: 10, isDirectory: false }
        : { contentBase64: Buffer.alloc(8).toString('base64'), bytesRead: 8, eof: false }
    )
    await expect(reader.read(0, 4)).rejects.toThrow('invalid file chunk')
  })
})
