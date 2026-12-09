/** How the figure list reads what its thumbnails need: a few files at a time, big images never. */

// Why 4: a long list asks for every visible thumbnail at once, and the host's RPC queue runs 8
// calls; four leave the rest of the app room on a slow link.
const MAX_THUMBNAIL_READS = 4
/** Images larger than this show their type and size in the list instead of a picture. */
export const FILE_THUMBNAIL_MAX_BYTES = 1_000_000

/** Runs at most `max` tasks at once; the rest start in the order they asked. */
export function createReadLimit(max: number): <T>(task: () => Promise<T>) => Promise<T> {
  let active = 0
  const waiting: (() => void)[] = []
  const acquire = (): Promise<void> => {
    if (active < max) {
      active++
      return Promise.resolve()
    }
    return new Promise((resolve) => waiting.push(resolve))
  }
  const release = (): void => {
    const next = waiting.shift()
    // Why hand the slot over: a caller arriving in between must not run a fifth read.
    if (next) {
      next()
    } else {
      active--
    }
  }
  return async (task) => {
    await acquire()
    try {
      return await task()
    } finally {
      release()
    }
  }
}

/** One queue for every thumbnail read of the figure list and its strip. */
export const limitThumbnailRead = createReadLimit(MAX_THUMBNAIL_READS)

/** A listed file's size from its `size:mtime` signature; null when the listing has none. */
export function signatureSize(signature: string | undefined): number | null {
  const size = Number(signature?.split(':')[0] || Number.NaN)
  return Number.isFinite(size) && size >= 0 ? size : null
}

/** A file's size when it is too large to download just for its thumbnail; null otherwise. */
export function largeFileBytes(signature: string | undefined): number | null {
  const size = signatureSize(signature)
  return size !== null && size > FILE_THUMBNAIL_MAX_BYTES ? size : null
}
