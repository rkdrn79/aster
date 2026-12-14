import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runResearchLocalShellCommand } from '../research-compute-transport'
import {
  copyHostFile,
  createLocalHostOps,
  createShellHostOps,
  HOST_READ_CHUNK_BYTES,
  type ResearchHostOps,
  type ResearchHostRunner
} from './research-host-ops'

const roots: string[] = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'aster-host-ops-'))
  roots.push(root)
  return root
}

/** An SSH host whose "ssh" is a local shell: the real command strings run, nothing leaves the machine. */
const localShellAsSsh: ResearchHostRunner = async (command, timeoutMs, stdin) => {
  const result = await runResearchLocalShellCommand(command, timeoutMs, stdin)
  return result.status === 'ok'
    ? { ok: true, stdout: result.stdout }
    : { ok: false, message: result.status === 'error' ? result.message : 'no answer', output: null }
}

const flavors: [string, () => ResearchHostOps][] = [
  ['this computer', () => createLocalHostOps()],
  ['an SSH host', () => createShellHostOps('Beta', localShellAsSsh)]
]

describe.each(flavors)('files on %s', (_name, make) => {
  it('writes, replaces, appends and reads text; a missing file is null, not empty', async () => {
    const ops = make()
    const path = join(folder(), 'a', 'b', 'note.txt')
    expect(await ops.readText(path)).toBeNull()
    expect(await ops.size(path)).toBeNull()
    await ops.writeText(path, 'héllo\n')
    await ops.appendText(path, 'second line\n')
    expect(await ops.readText(path)).toBe('héllo\nsecond line\n')
    expect(await ops.size(path)).toBe(Buffer.byteLength('héllo\nsecond line\n'))
    await ops.writeText(path, 'replaced')
    expect(await ops.readText(path)).toBe('replaced')
    expect(await ops.readText(path, 3)).toBe('rep')
  })

  it('keeps an empty file empty, and says it exists', async () => {
    const ops = make()
    const path = join(folder(), 'empty')
    await ops.writeText(path, '')
    expect(await ops.readText(path)).toBe('')
    expect(await ops.size(path)).toBe(0)
  })

  it('reads a piece of a binary file from an offset', async () => {
    const ops = make()
    const path = join(folder(), 'blob.bin')
    const data = randomBytes(5000)
    writeFileSync(path, data)
    const piece = await ops.readChunk(path, 1234, 777)
    expect(piece?.equals(data.subarray(1234, 1234 + 777))).toBe(true)
    expect((await ops.readChunk(path, 4990, 100))?.length).toBe(10)
    expect(await ops.readChunk(join(folder(), 'nope'), 0, 10)).toBeNull()
  })

  it('runs a shell command and reports a failure in words', async () => {
    const ops = make()
    expect(await ops.exec('echo hi')).toEqual({ ok: true, stdout: 'hi\n' })
    const failed = await ops.exec('echo oops >&2; exit 3')
    expect(failed.ok).toBe(false)
  })
})

describe('moving a file between two hosts', () => {
  it('copies binary data whole across several pieces', async () => {
    const from = folder()
    const to = folder()
    const data = randomBytes(HOST_READ_CHUNK_BYTES * 2 + 12_345)
    writeFileSync(join(from, 'code.bundle'), data)
    const sent = await copyHostFile(
      createLocalHostOps(),
      join(from, 'code.bundle'),
      createShellHostOps('Beta', localShellAsSsh),
      join(to, 'deep', 'code.bundle')
    )
    expect(sent).toBe(data.length)
    expect(readFileSync(join(to, 'deep', 'code.bundle')).equals(data)).toBe(true)
  })

  it('copies from an SSH host to this computer, and an empty file too', async () => {
    const from = folder()
    const to = folder()
    const data = randomBytes(300_000)
    writeFileSync(join(from, 'a'), data)
    writeFileSync(join(from, 'empty'), '')
    const ssh = createShellHostOps('ALPHA', localShellAsSsh)
    await copyHostFile(ssh, join(from, 'a'), createLocalHostOps(), join(to, 'a'))
    await copyHostFile(ssh, join(from, 'empty'), createLocalHostOps(), join(to, 'empty'))
    expect(readFileSync(join(to, 'a')).equals(data)).toBe(true)
    expect(readFileSync(join(to, 'empty')).length).toBe(0)
  })

  it('refuses a missing file and a file over the cap, saying what and how big', async () => {
    const dir = folder()
    writeFileSync(join(dir, 'big'), Buffer.alloc(3 * 1024 * 1024))
    const ops = createLocalHostOps()
    await expect(copyHostFile(ops, join(dir, 'none'), ops, join(dir, 'x'))).rejects.toThrow(
      /is not on this computer/
    )
    await expect(
      copyHostFile(ops, join(dir, 'big'), ops, join(dir, 'x'), { maxBytes: 1024 * 1024 })
    ).rejects.toThrow(/3 MiB, more than the 1 MiB Aster carries/)
  })

  it('does not say a transfer worked when the host cannot be reached', async () => {
    const down = createShellHostOps('Beta', async () => ({
      ok: false,
      message: 'This host is not connected.',
      output: null
    }))
    await expect(down.writeChunk('/x/y', Buffer.from('a'), false)).rejects.toThrow(
      /Could not write \/x\/y on Beta: This host is not connected/
    )
    await expect(down.readText('/x/y')).rejects.toThrow(/Could not read/)
  })
})
