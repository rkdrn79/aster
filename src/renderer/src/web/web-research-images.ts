import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { buildImageDataUri } from '../../../shared/image-data-uri'
import type { RuntimeFilePreviewResult } from '../../../shared/runtime-file-contracts'

// Why local: in the web client the local target is the paired host that owns the workspace.
const HOST = { kind: 'local' } as const
const CACHED = 48
// Reads in flight at once: a figure list asks for every thumbnail together, and the host answers
// them one at a time anyway, so the rest wait here instead of piling onto the link.
const CONCURRENT_READS = 4
// Pictures kept on this phone between visits, for images whose version the listing already knows.
const STORED_IMAGES = 150
const STORE_NAME = 'aster-host-images-v1'
const STORE_ORIGIN = 'https://aster.invalid/host-image/'

type Held = { version: string | undefined; url: string }

// Least recently shown last. Why blob URLs, not data URIs: the bytes live in the browser's own
// store rather than as a base64 string per picture in the page, and eviction can free them.
const memory = new Map<string, Held>()
const reading = new Map<string, Promise<string>>()
const waiting: (() => void)[] = []
let active = 0

function memoryKey(worktreeId: string, relativePath: string): string {
  return `${worktreeId}\0${relativePath}`
}

function release(held: Held): void {
  URL.revokeObjectURL(held.url)
}

function remember(key: string, version: string | undefined, blob: Blob): string {
  const previous = memory.get(key)
  if (previous) {
    release(previous)
    memory.delete(key)
  }
  const url = URL.createObjectURL(blob)
  memory.set(key, { version, url })
  if (memory.size > CACHED) {
    const oldest = memory.keys().next().value
    if (oldest !== undefined) {
      const evicted = memory.get(oldest)
      memory.delete(oldest)
      if (evicted) {
        // Why later: a picture still on screen when it is evicted must not lose its source at once.
        window.setTimeout(() => release(evicted), 30_000)
      }
    }
  }
  return url
}

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64.replace(/\s/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

async function withReadSlot<T>(read: () => Promise<T>): Promise<T> {
  if (active >= CONCURRENT_READS) {
    await new Promise<void>((resolve) => waiting.push(resolve))
  }
  active += 1
  try {
    return await read()
  } finally {
    active -= 1
    waiting.shift()?.()
  }
}

function storeRequest(worktreeId: string, relativePath: string, version: string): Request | null {
  try {
    return new Request(
      `${STORE_ORIGIN}${encodeURIComponent(worktreeId)}/${encodeURIComponent(relativePath)}?v=${encodeURIComponent(version)}`
    )
  } catch {
    return null
  }
}

async function openStore(): Promise<Cache | null> {
  // Why guarded: Cache Storage exists only on a secure origin (https or localhost).
  if (typeof caches === 'undefined') {
    return null
  }
  return caches.open(STORE_NAME).catch(() => null)
}

async function storedImage(
  worktreeId: string,
  relativePath: string,
  version: string
): Promise<Blob | null> {
  const request = storeRequest(worktreeId, relativePath, version)
  const store = request ? await openStore() : null
  const hit = request && store ? await store.match(request).catch(() => undefined) : undefined
  return hit ? hit.blob().catch(() => null) : null
}

async function storeImage(
  worktreeId: string,
  relativePath: string,
  version: string,
  blob: Blob
): Promise<void> {
  const request = storeRequest(worktreeId, relativePath, version)
  const store = request ? await openStore() : null
  if (!request || !store) {
    return
  }
  try {
    // One version per picture: the older copies of this path are of no use now.
    const prefix = request.url.slice(0, request.url.indexOf('?'))
    for (const old of await store.keys()) {
      if (old.url.startsWith(prefix) && old.url !== request.url) {
        await store.delete(old)
      }
    }
    await store.put(request, new Response(blob, { headers: { 'Content-Type': blob.type } }))
    const entries = await store.keys()
    for (const old of entries.slice(0, Math.max(0, entries.length - STORED_IMAGES))) {
      await store.delete(old)
    }
  } catch {
    // A full or blocked store only costs the next visit a read.
  }
}

async function readFromHost(worktreeId: string, relativePath: string): Promise<{ blob: Blob }> {
  const preview = await withReadSlot(() =>
    callRuntimeRpc<RuntimeFilePreviewResult>(HOST, 'files.readPreview', {
      worktree: `id:${worktreeId}`,
      relativePath
    })
  )
  // Why the data URI check: it refuses a picture too large to decode safely, and a non-image.
  const accepted = preview.isImage ? buildImageDataUri(preview.mimeType, preview.content) : null
  if (!accepted) {
    throw new Error(
      `${relativePath.split('/').at(-1) ?? relativePath} is not an image this phone can show.`
    )
  }
  return { blob: new Blob([bytesOf(preview.content)], { type: preview.mimeType }) }
}

/**
 * A workspace image (PNG, JPEG, SVG, …) as a URL the page can show, through the host's file
 * preview; the host caps its size for a paired client. A picture is read once and kept: in memory
 * while scrolling, and, when its `version` (the listing's size and time) is known, on this phone
 * between visits, so reopening a figure that did not change costs no read at all.
 */
export async function readHostImage(
  worktreeId: string,
  relativePath: string,
  options: { version?: string; fresh?: boolean } = {}
): Promise<string> {
  const key = memoryKey(worktreeId, relativePath)
  // Why `||`: an empty version is the listing saying it does not know.
  const version = options.version || undefined
  const held = memory.get(key)
  if (held && !options.fresh && held.version === version) {
    // Least recently shown last, so the oldest is what a full cache drops.
    memory.delete(key)
    memory.set(key, held)
    return held.url
  }
  const shareKey = `${key}\0${version ?? ''}\0${options.fresh === true}`
  const running = reading.get(shareKey)
  if (running) {
    return running
  }
  const load = (async (): Promise<string> => {
    if (version && !options.fresh) {
      const stored = await storedImage(worktreeId, relativePath, version)
      if (stored) {
        return remember(key, version, stored)
      }
    }
    const { blob } = await readFromHost(worktreeId, relativePath)
    if (version) {
      void storeImage(worktreeId, relativePath, version, blob)
    }
    return remember(key, version, blob)
  })().finally(() => {
    reading.delete(shareKey)
  })
  reading.set(shareKey, load)
  return load
}

/** For tests: forgets every kept picture. */
export function resetHostImagesForTests(): void {
  for (const held of memory.values()) {
    release(held)
  }
  memory.clear()
  reading.clear()
  waiting.length = 0
  active = 0
}
