import { Buffer } from 'node:buffer'
import { appendFile, mkdir, open, rename, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { quotePosixShell } from '../../../shared/shell-argument-quoting'
import { isENOENT } from '../../ipc/filesystem-path-containment'
import {
  runResearchComputeCommand,
  runResearchLocalShellCommand
} from '../research-compute-transport'

/**
 * What the desktop does on a server or on the home host: run a shell command, read and write
 * files. One interface, so a launch is the same whether a host is this computer, an SSH target,
 * or (in tests) a folder on this computer.
 */
export type HostExecResult =
  | { ok: true; stdout: string }
  | { ok: false; message: string; output: string | null }

export type ResearchHostOps = {
  /** The name used in messages: `Beta`, `this computer`. */
  label: string
  /** `sh -c` on the host. */
  exec(command: string, timeoutMs?: number, stdin?: string): Promise<HostExecResult>
  /** The file as text (up to `maxBytes`), or null when it is not there. */
  readText(path: string, maxBytes?: number): Promise<string | null>
  /** Bytes from `offset`, or null when the file is not there. */
  readChunk(path: string, offset: number, length: number): Promise<Buffer | null>
  /** Size in bytes, or null when the file is not there. */
  size(path: string): Promise<number | null>
  /** Replaces the file whole (creating its folder), never leaving half of it. */
  writeText(path: string, content: string): Promise<void>
  appendText(path: string, content: string): Promise<void>
  /** Writes one piece of a binary file; the first piece starts it, later ones append. */
  writeChunk(path: string, data: Buffer, append: boolean): Promise<void>
  mkdirp(path: string): Promise<void>
}

/** Raw bytes per exec when moving a binary file; ssh exec output is capped near 1 MiB. */
export const HOST_READ_CHUNK_BYTES = 512 * 1024
export const HOST_WRITE_CHUNK_BYTES = 1024 * 1024
const DEFAULT_TIMEOUT_MS = 60_000
const DEFAULT_MAX_TEXT_BYTES = 512 * 1024

function failure(result: HostExecResult, action: string): Error {
  return new Error(`${action}: ${result.ok ? 'it did not answer' : result.message}`.slice(0, 500))
}

/** The files and processes of this computer. */
export function createLocalHostOps(label = 'this computer'): ResearchHostOps {
  return {
    label,
    exec: async (command, timeoutMs = DEFAULT_TIMEOUT_MS, stdin) => {
      const result = await runResearchLocalShellCommand(command, timeoutMs, stdin)
      return result.status === 'ok'
        ? { ok: true, stdout: result.stdout }
        : {
            ok: false,
            message: result.status === 'error' ? result.message : 'It did not answer.',
            output: result.status === 'error' ? result.output : null
          }
    },
    readText: async (path, maxBytes = DEFAULT_MAX_TEXT_BYTES) => {
      try {
        const handle = await open(path, 'r')
        try {
          const buffer = Buffer.alloc(maxBytes)
          const { bytesRead } = await handle.read(buffer, 0, maxBytes, 0)
          return buffer.subarray(0, bytesRead).toString('utf8')
        } finally {
          await handle.close()
        }
      } catch (error) {
        if (isENOENT(error)) {
          return null
        }
        throw error
      }
    },
    readChunk: async (path, offset, length) => {
      try {
        const handle = await open(path, 'r')
        try {
          const buffer = Buffer.alloc(length)
          const { bytesRead } = await handle.read(buffer, 0, length, offset)
          return buffer.subarray(0, bytesRead)
        } finally {
          await handle.close()
        }
      } catch (error) {
        if (isENOENT(error)) {
          return null
        }
        throw error
      }
    },
    size: async (path) => {
      try {
        return (await stat(path)).size
      } catch (error) {
        if (isENOENT(error)) {
          return null
        }
        throw error
      }
    },
    writeText: async (path, content) => {
      await mkdir(dirname(path), { recursive: true })
      const temporary = `${path}.aster-${process.pid}`
      await writeFile(temporary, content, 'utf8')
      await rename(temporary, path)
    },
    appendText: async (path, content) => {
      await mkdir(dirname(path), { recursive: true })
      await appendFile(path, content, 'utf8')
    },
    writeChunk: async (path, data, append) => {
      await mkdir(dirname(path), { recursive: true })
      await (append ? appendFile(path, data) : writeFile(path, data))
    },
    mkdirp: async (path) => {
      await mkdir(path, { recursive: true })
    }
  }
}

export type ResearchHostRunner = (
  command: string,
  timeoutMs: number,
  stdin?: string
) => Promise<HostExecResult>

/** A server reached over SSH: the desktop's own connection to that target. */
export function sshHostRunner(targetId: string): ResearchHostRunner {
  return async (command, timeoutMs, stdin) => {
    const result = await runResearchComputeCommand(targetId, true, command, timeoutMs, stdin)
    if (result.status === 'ok') {
      return { ok: true, stdout: result.stdout }
    }
    return result.status === 'error'
      ? { ok: false, message: result.message, output: result.output }
      : { ok: false, message: 'This host is not connected.', output: null }
  }
}

const PRESENT = 'F'
const MISSING = 'M'

/**
 * Files and processes of a host that only a shell reaches (an SSH target). Binary pieces travel
 * as base64 so every layer between here and the host keeps them whole.
 */
export function createShellHostOps(label: string, run: ResearchHostRunner): ResearchHostOps {
  const q = quotePosixShell
  const exec: ResearchHostOps['exec'] = (command, timeoutMs = DEFAULT_TIMEOUT_MS, stdin) =>
    run(command, timeoutMs, stdin)
  /** Splits the one-letter header off a read; null when the file is missing. */
  const body = (result: HostExecResult, action: string): string | null => {
    if (!result.ok) {
      throw failure(result, action)
    }
    const newline = result.stdout.indexOf('\n')
    const head = newline === -1 ? result.stdout : result.stdout.slice(0, newline)
    if (head === MISSING) {
      return null
    }
    if (head !== PRESENT) {
      throw new Error(`${action}: unexpected answer from ${label}.`)
    }
    return newline === -1 ? '' : result.stdout.slice(newline + 1)
  }
  return {
    label,
    exec,
    readText: async (path, maxBytes = DEFAULT_MAX_TEXT_BYTES) => {
      const result = await exec(
        `if [ -f ${q(path)} ]; then printf '${PRESENT}\\n'; head -c ${maxBytes} ${q(path)}; else printf '${MISSING}\\n'; fi`
      )
      return body(result, `Could not read ${path} on ${label}`)
    },
    readChunk: async (path, offset, length) => {
      const result = await exec(
        `if [ -f ${q(path)} ]; then printf '${PRESENT}\\n'; tail -c +${offset + 1} ${q(path)} | head -c ${length} | base64 | tr -d '\\n'; else printf '${MISSING}\\n'; fi`
      )
      const text = body(result, `Could not read ${path} on ${label}`)
      return text === null ? null : Buffer.from(text.trim(), 'base64')
    },
    size: async (path) => {
      const result = await exec(
        `if [ -f ${q(path)} ]; then printf '${PRESENT}\\n'; wc -c < ${q(path)}; else printf '${MISSING}\\n'; fi`
      )
      const text = body(result, `Could not read the size of ${path} on ${label}`)
      return text === null ? null : Number(text.trim())
    },
    writeText: async (path, content) => {
      const folder = path.slice(0, path.lastIndexOf('/')) || '/'
      const result = await exec(
        `mkdir -p ${q(folder)} && cat > ${q(`${path}.aster-tmp`)} && mv -f ${q(`${path}.aster-tmp`)} ${q(path)}`,
        DEFAULT_TIMEOUT_MS,
        content
      )
      if (!result.ok) {
        throw failure(result, `Could not write ${path} on ${label}`)
      }
    },
    appendText: async (path, content) => {
      const folder = path.slice(0, path.lastIndexOf('/')) || '/'
      const result = await exec(
        `mkdir -p ${q(folder)} && cat >> ${q(path)}`,
        DEFAULT_TIMEOUT_MS,
        content
      )
      if (!result.ok) {
        throw failure(result, `Could not append to ${path} on ${label}`)
      }
    },
    writeChunk: async (path, data, append) => {
      const folder = path.slice(0, path.lastIndexOf('/')) || '/'
      const result = await exec(
        `mkdir -p ${q(folder)} && base64 -d ${append ? '>>' : '>'} ${q(path)}`,
        DEFAULT_TIMEOUT_MS,
        data.toString('base64')
      )
      if (!result.ok) {
        throw failure(result, `Could not write ${path} on ${label}`)
      }
    },
    mkdirp: async (path) => {
      const result = await exec(`mkdir -p ${q(path)}`)
      if (!result.ok) {
        throw failure(result, `Could not create ${path} on ${label}`)
      }
    }
  }
}

/**
 * Copies one file between two hosts through this computer, a piece at a time. `onProgress` gets
 * the bytes copied so far.
 */
export async function copyHostFile(
  from: ResearchHostOps,
  fromPath: string,
  to: ResearchHostOps,
  toPath: string,
  options: { maxBytes?: number } = {}
): Promise<number> {
  const size = await from.size(fromPath)
  if (size === null) {
    throw new Error(`${fromPath} is not on ${from.label}.`)
  }
  if (options.maxBytes !== undefined && size > options.maxBytes) {
    throw new Error(
      `${fromPath} is ${Math.round(size / 1024 / 1024)} MiB, more than the ${Math.round(options.maxBytes / 1024 / 1024)} MiB Aster carries between servers.`
    )
  }
  let offset = 0
  if (size === 0) {
    await to.writeChunk(toPath, Buffer.alloc(0), false)
  }
  while (offset < size) {
    const chunk = await from.readChunk(fromPath, offset, HOST_READ_CHUNK_BYTES)
    if (!chunk || chunk.length === 0) {
      throw new Error(`${fromPath} ended early on ${from.label}.`)
    }
    await to.writeChunk(toPath, chunk, offset > 0)
    offset += chunk.length
  }
  return size
}
