import { describe, expect, it } from 'vitest'
import {
  FILE_THUMBNAIL_MAX_BYTES,
  createReadLimit,
  largeFileBytes,
  signatureSize
} from './research-figure-thumbnail-reads'

describe('file thumbnail size gate', () => {
  it('reads the size from the listing signature', () => {
    expect(signatureSize('6300000:1733700000000')).toBe(6_300_000)
    expect(signatureSize('0:5')).toBe(0)
    expect(signatureSize('')).toBeNull()
    expect(signatureSize(undefined)).toBeNull()
    expect(signatureSize('x:5')).toBeNull()
  })

  it('skips images over 1 MB and keeps smaller or unknown ones', () => {
    expect(largeFileBytes(`${FILE_THUMBNAIL_MAX_BYTES + 1}:5`)).toBe(FILE_THUMBNAIL_MAX_BYTES + 1)
    expect(largeFileBytes('2690045:5')).toBe(2_690_045)
    expect(largeFileBytes(`${FILE_THUMBNAIL_MAX_BYTES}:5`)).toBeNull()
    expect(largeFileBytes('2048:5')).toBeNull()
    expect(largeFileBytes('')).toBeNull()
  })
})

describe('createReadLimit', () => {
  it('runs at most the limit at once, in the order asked, and survives failures', async () => {
    const limit = createReadLimit(4)
    let running = 0
    let most = 0
    const started: number[] = []
    const releases: (() => void)[] = []
    const tasks = Array.from({ length: 10 }, (_, index) =>
      limit(async () => {
        started.push(index)
        running++
        most = Math.max(most, running)
        await new Promise<void>((resolve) => releases.push(resolve))
        running--
        if (index === 2) {
          throw new Error('unreadable')
        }
        return index
      })
    )
    const settled = Promise.allSettled(tasks)
    // Each round finishes whatever is running; three rounds drain ten tasks four at a time.
    for (let round = 0; round < 5; round++) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      releases.splice(0).forEach((release) => release())
    }
    const results = await settled
    expect(most).toBe(4)
    expect(started).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
  })
})
