import { createHash } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { runProcess } from '@orca/process-host'
import type { ResearchRemoteHarness } from './research-remote-run-deps'

/**
 * The research harness as a file a server can unpack: the same folder the desktop's own agents
 * use, minus its tests. A server keeps one copy per content hash, so a launch ships it once.
 */
const SKIPPED = /(^|\/)(node_modules|__fixtures__|test-fixtures|\.git)(\/|$)|\.test\.m?[jt]s$/

async function harnessFiles(directory: string): Promise<string[]> {
  const found: string[] = []
  const walk = async (folder: string): Promise<void> => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name)
      const rel = relative(directory, path).split(sep).join('/')
      if (SKIPPED.test(rel)) {
        continue
      }
      if (entry.isDirectory()) {
        await walk(path)
      } else if (entry.isFile()) {
        found.push(rel)
      }
    }
  }
  await walk(directory)
  return found.sort()
}

async function hashFiles(directory: string, files: readonly string[]): Promise<string> {
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(`${file}\0`)
    hash.update(await readFile(join(directory, file)))
    hash.update('\0')
  }
  return hash.digest('hex').slice(0, 16)
}

const archives = new Map<string, Promise<Buffer>>()

async function buildArchive(directory: string, files: readonly string[]): Promise<Buffer> {
  const work = await mkdtemp(join(tmpdir(), 'aster-harness-'))
  try {
    const list = join(work, 'files.txt')
    const out = join(work, 'harness.tgz')
    await writeFile(list, `${files.join('\n')}\n`)
    const result = await runProcess({
      program: 'tar',
      args: ['-czf', out, '-C', directory, '-T', list],
      // Why: macOS tar would add ._ files that a Linux tar then unpacks as clutter.
      env: { ...process.env, COPYFILE_DISABLE: '1' },
      timeoutMs: 120_000
    })
    if (result.code !== 0) {
      throw new Error(`Could not pack the research harness: ${result.stderr.trim().slice(0, 300)}`)
    }
    return await readFile(out)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

/** Hashes the harness folder now; packs it the first time a server asks for it. */
export async function createResearchRemoteHarness(
  directory: string
): Promise<ResearchRemoteHarness> {
  const files = await harnessFiles(directory)
  if (!files.includes('cli.mjs')) {
    throw new Error('This build does not include the research harness.')
  }
  const hash = await hashFiles(directory, files)
  return {
    hash,
    archive: () => {
      let pending = archives.get(hash)
      if (!pending) {
        pending = buildArchive(directory, files)
        archives.set(hash, pending)
        // Why drop a failure: the next launch should try to pack it again.
        pending.catch(() => archives.delete(hash))
      }
      return pending
    }
  }
}
