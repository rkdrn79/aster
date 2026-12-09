/**
 * A figure scene read without its embedded images, for the figure list. Excalidraw writes the
 * scene's top-level keys as `type, version, source, elements, appState, files`, and `files` holds
 * every image as base64: most of a scene's bytes. The list needs only `elements` (title, caption,
 * thumbnail), so it reads blocks from the start until the top-level `"files"` key, and keeps
 * everything before it with an empty `files`. Anything unusual makes the caller read the whole file.
 */

/** Reads up to `length` bytes at `offset`; fewer only at the end of the file. */
export type SceneByteReader = (offset: number, length: number) => Promise<Uint8Array>

// Why 128 KiB: the scenes measured put `"files"` 76–118 KB in, so one read usually finds it, and
// it stays under both the local (256 KiB) and the remote (384 KiB) range caps.
export const SCENE_HEAD_BLOCK_BYTES = 128 * 1024
/** Past this without a top-level `"files"`, the scene is read whole. */
export const SCENE_HEAD_MAX_BYTES = 2 * 1024 * 1024
/** Below this a scene is read whole: one read costs less than blocks and a tail check. */
export const SCENE_HEAD_MIN_FILE_BYTES = 256 * 1024
/** The end of the file read to confirm `files` is the scene's last key. */
export const SCENE_TAIL_BYTES = 8 * 1024

const QUOTE = 0x22
const BACKSLASH = 0x5c
const COLON = 0x3a
const COMMA = 0x2c
const OPEN_BRACE = 0x7b
const CLOSE_BRACE = 0x7d
const OPEN_BRACKET = 0x5b
const CLOSE_BRACKET = 0x5d
// A key longer than this is never one the scan looks for, so its bytes are not kept.
const MAX_KEY_BYTES = 32
// Keys of an Excalidraw file record (`{ id, mimeType, dataURL, created, lastRetrieved }`).
const FILE_RECORD_KEYS = new Set(['created', 'lastRetrieved', 'dataURL', 'mimeType'])

function isSpace(byte: number): boolean {
  return byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09
}

function asciiKey(bytes: readonly number[] | Uint8Array): string {
  return String.fromCharCode(...bytes)
}

/** What a forward scan found so far; `filesKeyAt` is the absolute offset of `"files"`'s quote. */
export type SceneHeadScan = {
  readonly filesKeyAt: number | null
  /** The top-level keys before `files`, in order (null for an escaped or long one). */
  readonly keys: readonly (string | null)[]
  /** After `files`: `last` once the scene closed, `more` once another key followed. */
  readonly afterFiles: 'unknown' | 'last' | 'more'
  push: (bytes: Uint8Array, offset: number) => void
}

/**
 * A byte-level JSON scan fed block by block: it tracks strings (and their escapes) and nesting,
 * so `"files"` inside an element's text, or a nested `files`, never counts. Multi-byte UTF-8
 * never contains these ASCII bytes, so bytes need no decoding.
 */
export function createSceneHeadScan(): SceneHeadScan {
  let depth = 0
  let inString = false
  let escaped = false
  let stringStart = 0
  let stringDepth = 0
  let stringBytes: number[] = []
  let stringPlain = true
  // A finished top-level string that becomes a key if a colon follows.
  let candidate: { start: number; name: string | null } | null = null
  const keys: (string | null)[] = []
  let filesKeyAt: number | null = null
  let afterFiles: SceneHeadScan['afterFiles'] = 'unknown'

  const push = (bytes: Uint8Array, offset: number): void => {
    for (let index = 0; index < bytes.length && afterFiles === 'unknown'; index++) {
      const byte = bytes[index]
      if (inString) {
        if (escaped) {
          escaped = false
        } else if (byte === BACKSLASH) {
          escaped = true
          stringPlain = false
        } else if (byte === QUOTE) {
          inString = false
          if (stringDepth === 1 && filesKeyAt === null) {
            candidate = { start: stringStart, name: stringPlain ? asciiKey(stringBytes) : null }
          }
        } else if (stringDepth === 1 && stringPlain) {
          if (stringBytes.length < MAX_KEY_BYTES) {
            stringBytes.push(byte)
          } else {
            stringPlain = false
          }
        }
        continue
      }
      if (isSpace(byte)) {
        continue
      }
      if (byte === QUOTE) {
        inString = true
        stringStart = offset + index
        stringDepth = depth
        stringBytes = []
        stringPlain = true
        candidate = null
        continue
      }
      if (byte === COLON && candidate && depth === 1 && filesKeyAt === null) {
        keys.push(candidate.name)
        if (candidate.name === 'files') {
          filesKeyAt = candidate.start
        }
      }
      candidate = null
      if (byte === OPEN_BRACE || byte === OPEN_BRACKET) {
        depth++
      } else if (byte === CLOSE_BRACE || byte === CLOSE_BRACKET) {
        depth--
        if (filesKeyAt !== null && depth === 0) {
          afterFiles = 'last'
        }
      } else if (byte === COMMA && filesKeyAt !== null && depth === 1) {
        afterFiles = 'more'
      }
    }
  }

  return {
    get filesKeyAt() {
      return filesKeyAt
    },
    get keys() {
      return keys
    },
    get afterFiles() {
      return afterFiles
    },
    push
  }
}

/** The quote opening the string that ends at `close`; -1 when it may lie before the window. */
function stringOpening(bytes: Uint8Array, close: number): number {
  for (let index = close - 1; index >= 0; index--) {
    if (bytes[index] !== QUOTE) {
      continue
    }
    let before = index - 1
    while (before >= 0 && bytes[before] === BACKSLASH) {
      before--
    }
    // Why: a backslash just before the window could escape this quote.
    if (before < 0) {
      return -1
    }
    if ((index - 1 - before) % 2 === 0) {
      return index
    }
  }
  return -1
}

/**
 * Whether the scene's last top-level member is `files` (its key at `filesKeyAt`), read backwards
 * from the file's last bytes. The end must be `}` closing `files`' object and `}` closing the
 * scene. Scanning back, the member's key settles it when the window reaches it; otherwise a file
 * record's own key (`created`, `dataURL`, …) inside that object does.
 */
export function sceneEndsWithFiles(
  tail: Uint8Array,
  tailStart: number,
  filesKeyAt: number
): boolean {
  let index = tail.length - 1
  const skipSpace = (): void => {
    while (index >= 0 && isSpace(tail[index])) {
      index--
    }
  }
  skipSpace()
  if (tail[index] !== CLOSE_BRACE) {
    return false
  }
  index--
  skipSpace()
  if (tail[index] !== CLOSE_BRACE) {
    return false
  }
  index--
  // Depth inside the scene's last value: 1 is its own object, 2 one of its records.
  let depth = 1
  let next = CLOSE_BRACE
  let recordSeen = false
  while (index >= 0) {
    const byte = tail[index]
    if (byte === QUOTE) {
      const open = stringOpening(tail, index)
      if (open < 0) {
        return recordSeen
      }
      if (next === COLON && index - open - 1 <= MAX_KEY_BYTES) {
        const name = asciiKey(tail.subarray(open + 1, index))
        if (depth === 0) {
          return name === 'files' && tailStart + open === filesKeyAt
        }
        if (depth === 2 && FILE_RECORD_KEYS.has(name)) {
          recordSeen = true
        }
      }
      next = QUOTE
      index = open - 1
      continue
    }
    if (byte === CLOSE_BRACE || byte === CLOSE_BRACKET) {
      depth++
    } else if (byte === OPEN_BRACE || byte === OPEN_BRACKET) {
      depth--
      if (depth < 0) {
        return false
      }
    }
    if (!isSpace(byte)) {
      next = byte
    }
    index--
  }
  return recordSeen
}

function joinBytes(blocks: readonly Uint8Array[], length: number): Uint8Array {
  const joined = new Uint8Array(length)
  let offset = 0
  for (const block of blocks) {
    const take = Math.min(block.length, length - offset)
    joined.set(block.subarray(0, take), offset)
    offset += take
    if (offset >= length) {
      break
    }
  }
  return joined
}

/**
 * The scene's text with `"files": {}`, read block by block from the start; null when it must be
 * read whole instead: a small file, no top-level `files` within the cap, `elements` not before it,
 * `files` not the last key, a short read, or text that does not parse.
 */
export async function readSceneWithoutFiles(
  read: SceneByteReader,
  size: number
): Promise<string | null> {
  if (!Number.isFinite(size) || size < SCENE_HEAD_MIN_FILE_BYTES) {
    return null
  }
  const tailLength = Math.min(SCENE_TAIL_BYTES, size)
  // Why now: on a slow link the tail's round trip overlaps the first block's.
  const tail = read(size - tailLength, tailLength).then(
    (bytes) => (bytes.length === tailLength ? bytes : null),
    () => null
  )
  const scan = createSceneHeadScan()
  const blocks: Uint8Array[] = []
  let offset = 0
  const limit = Math.min(size, SCENE_HEAD_MAX_BYTES)
  while (offset < limit && scan.filesKeyAt === null) {
    const length = Math.min(SCENE_HEAD_BLOCK_BYTES, size - offset)
    const bytes = await read(offset, length)
    if (bytes.length !== length) {
      return null
    }
    scan.push(bytes, offset)
    blocks.push(bytes)
    offset += bytes.length
  }
  const filesKeyAt = scan.filesKeyAt
  if (filesKeyAt === null || !scan.keys.includes('elements') || scan.afterFiles === 'more') {
    return null
  }
  if (scan.afterFiles === 'unknown') {
    const end = await tail
    if (!end || !sceneEndsWithFiles(end, size - tailLength, filesKeyAt)) {
      return null
    }
  }
  const head = new TextDecoder().decode(joinBytes(blocks, filesKeyAt))
  const text = `${head}"files": {}\n}\n`
  try {
    JSON.parse(text)
  } catch {
    return null
  }
  return text
}

// Why: the list reads scenes without their images, so each image draws as a quiet box its size.
const IMAGE_PLACEHOLDER_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" preserveAspectRatio="none"><rect width="1" height="1" fill="#e9ebee"/></svg>'
)}`

/**
 * The scene's image files, with a neutral box for each image whose file is missing: Excalidraw's
 * SVG export draws nothing for those, which reads as a gap rather than a picture left out.
 */
export function filesWithImagePlaceholders(
  elements: readonly { type: string; fileId?: string | null }[],
  files: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...files }
  for (const element of elements) {
    if (element.type === 'image' && element.fileId && !result[element.fileId]) {
      result[element.fileId] = {
        id: element.fileId,
        mimeType: 'image/svg+xml',
        dataURL: IMAGE_PLACEHOLDER_URL,
        created: 0
      }
    }
  }
  return result
}
