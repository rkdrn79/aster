import { createReadStream } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { StringDecoder } from 'node:string_decoder'

/** Longest line kept in an excerpt; longer ones end with an ellipsis. */
export const EXCERPT_LINE_CHARS = 300
const MAX_PENDING_CHARS = 1024 * 1024
const COUNT_CHUNK_BYTES = 1024 * 1024
const ESCAPE = String.fromCharCode(27)
const ANSI_ESCAPE = new RegExp(`${ESCAPE}\\[[0-9;?]*[ -/]*[@-~]`, 'gu')

/**
 * One log line as an agent should read it: no ANSI colors, and for a progress bar redrawn with
 * carriage returns only its last state, which is what the line ended up showing.
 */
export function cleanLogLine(raw) {
  let line = raw
  if (line.includes('\r')) {
    const parts = line.split('\r').filter((part) => part.trim())
    line = parts.at(-1) ?? ''
  }
  return line.includes(ESCAPE) ? line.replace(ANSI_ESCAPE, '') : line
}

export function clipLine(line, limit = EXCERPT_LINE_CHARS) {
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line
}

/** Number of `\n` bytes in the first `limit` bytes of the file. */
export async function countNewlines(file, limit) {
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.alloc(COUNT_CHUNK_BYTES)
    let count = 0
    for (let position = 0; position < limit;) {
      const { bytesRead } = await handle.read(
        buffer,
        0,
        Math.min(buffer.length, limit - position),
        position
      )
      if (bytesRead === 0) {
        break
      }
      for (let index = buffer.indexOf(10); index !== -1 && index < bytesRead;) {
        count += 1
        index = buffer.indexOf(10, index + 1)
      }
      position += bytesRead
    }
    return count
  } finally {
    await handle.close()
  }
}

/** Size in bytes and line count of a regular file, or null when there is none. */
export async function logExtent(file) {
  const details = await lstat(file).catch(() => null)
  if (!details?.isFile()) {
    return null
  }
  if (details.size === 0) {
    return { bytes: 0, lines: 0 }
  }
  const newlines = await countNewlines(file, details.size)
  const last = await open(file, 'r').then(async (handle) => {
    try {
      const byte = Buffer.alloc(1)
      await handle.read(byte, 0, 1, details.size - 1)
      return byte[0]
    } finally {
      await handle.close()
    }
  })
  return { bytes: details.size, lines: newlines + (last === 10 ? 0 : 1) }
}

/**
 * Streams the lines of a file from byte `from` on, calling `onLine(text, number)` with the raw
 * line (without its newline). A scan that starts mid-file drops the partial first line and
 * numbers the rest from the file's true line count. `onLine` returning `false` stops the scan.
 * A line longer than 1 MiB is cut at that length.
 */
export async function scanLines(file, { from = 0, onLine }) {
  let lineNumber = 1
  let skipPartial = false
  let streamStart = 0
  if (from > 0) {
    lineNumber = (await countNewlines(file, from - 1)) + 2
    skipPartial = true
    streamStart = from - 1
  }
  const decoder = new StringDecoder('utf8')
  const stream = createReadStream(file, { start: streamStart, highWaterMark: 256 * 1024 })
  let pending = ''
  let stopped = false
  const emit = (text) => {
    if (onLine(text.replace(/\r$/u, ''), lineNumber) === false) {
      stopped = true
    }
    lineNumber += 1
  }
  try {
    for await (const chunk of stream) {
      const parts = (pending + decoder.write(chunk)).split('\n')
      pending = parts.pop()
      for (const part of parts) {
        if (skipPartial) {
          skipPartial = false
          continue
        }
        emit(part)
        if (stopped) {
          return { lines: lineNumber - 1, stopped }
        }
      }
      if (pending.length > MAX_PENDING_CHARS) {
        pending = pending.slice(0, MAX_PENDING_CHARS)
      }
    }
  } finally {
    stream.destroy()
  }
  pending += decoder.end()
  if (pending && !skipPartial) {
    emit(pending)
  }
  return { lines: lineNumber - 1, stopped }
}

/**
 * The last `count` lines with their true numbers, read from the end of the file. Returns the
 * file's line total too, so a caller can say where the excerpt sits.
 */
export async function tailLines(file, count) {
  const extent = await logExtent(file)
  if (!extent || extent.bytes === 0) {
    return { totalLines: 0, lines: [] }
  }
  const handle = await open(file, 'r')
  try {
    let window = Math.min(extent.bytes, Math.max(64 * 1024, count * 400))
    for (;;) {
      const start = extent.bytes - window
      const buffer = Buffer.alloc(window)
      await handle.read(buffer, 0, window, start)
      const segments = buffer.toString('utf8').split('\n')
      if (segments.at(-1) === '') {
        segments.pop()
      }
      const whole = start > 0 ? segments.slice(1) : segments
      if (whole.length >= count || start === 0 || window >= 16 * 1024 * 1024) {
        const kept = whole.slice(-count)
        const first = extent.lines - kept.length + 1
        return {
          totalLines: extent.lines,
          lines: kept.map((text, index) => ({
            n: first + index,
            text: clipLine(cleanLogLine(text.replace(/\r$/u, '')))
          }))
        }
      }
      window = Math.min(extent.bytes, window * 4)
    }
  } finally {
    await handle.close()
  }
}
