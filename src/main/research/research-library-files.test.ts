import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ net: { fetch: vi.fn() } }))
vi.mock('../startup/main-process-state', () => ({ mainProcessState: { store: {} } }))
vi.mock('../ipc/local-file-access-resolution', () => ({
  resolveDesktopAuthorizedPath: async (path: string) => path
}))

import { importPdfBytes } from './research-library-files'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

async function project(): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'aster-library-drop-')))
  roots.push(root)
  return root
}

describe('Library PDF import from bytes', () => {
  it('copies a dropped PDF into the papers folder under a safe name', async () => {
    const root = await project()
    const bytes = new TextEncoder().encode('%PDF-1.7\n%%EOF')
    const result = await importPdfBytes(root, 'My Paper (v2).pdf', bytes)
    expect(result.fileStem).toBe('My Paper (v2)')
    expect(result.relativePath).toBe('.aster/library/papers/My-Paper-v2.pdf')
    expect(await readFile(join(root, result.relativePath), 'utf8')).toBe('%PDF-1.7\n%%EOF')
  })

  it('refuses a file that is not a PDF', async () => {
    const root = await project()
    await expect(
      importPdfBytes(root, 'notes.pdf', new TextEncoder().encode('hello world'))
    ).rejects.toThrow('not a PDF')
  })
})
