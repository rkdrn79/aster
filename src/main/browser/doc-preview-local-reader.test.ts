import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../ipc/runtime-environments/runtime-environment-transport-routing', () => ({
  callRuntimeEnvironment: vi.fn(() => {
    throw new Error('a local grant must never reach a paired host')
  })
}))
vi.mock('../persistence', () => ({ getCanonicalUserDataPath: () => '/tmp/user-data' }))

import { readDocPreviewFile } from './doc-preview-file-reader'
import {
  authorizeDocPreviewDirectory,
  mintDocPreviewGrant,
  revokeAllDocPreviewGrants,
  type DocPreviewGrant
} from './doc-preview-grant-registry'

// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
)

let workspace: string

function mintLocal(entry = 'reports/index.html'): DocPreviewGrant {
  return mintDocPreviewGrant({
    owner: { kind: 'local' },
    requestBase: workspace,
    root: join(workspace, entry, '..'),
    entryRelativePath: entry,
    browserPageId: 'research-html-1'
  })
}

beforeEach(() => {
  revokeAllDocPreviewGrants()
  workspace = realpathSync(mkdtempSync(join(tmpdir(), 'doc-preview-local-')))
  mkdirSync(join(workspace, 'reports', 'img'), { recursive: true })
  writeFileSync(join(workspace, 'reports', 'index.html'), '<link rel="stylesheet" href="a.css">')
  writeFileSync(join(workspace, 'reports', 'a.css'), 'body { color: rgb(1, 2, 3) }')
  writeFileSync(join(workspace, 'reports', 'img', 'fig.png'), PNG)
  writeFileSync(join(workspace, '.env'), 'SECRET=1')
})

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true })
})

describe('local document previews', () => {
  it('serves the document and the assets in its folder from this disk', async () => {
    const grant = mintLocal()

    const page = await readDocPreviewFile(grant, 'reports/index.html')
    const css = await readDocPreviewFile(grant, 'reports/a.css')
    const image = await readDocPreviewFile(grant, 'reports/img/fig.png')

    expect(page).toMatchObject({ ok: true, contentType: 'text/html; charset=utf-8' })
    expect(css.ok && css.bytes.toString('utf8')).toBe('body { color: rgb(1, 2, 3) }')
    expect(image).toMatchObject({ ok: true, contentType: 'image/png' })
    expect(image.ok && image.bytes.equals(PNG)).toBe(true)
  })

  it('asks before reading outside the document folder, and reads once allowed', async () => {
    const grant = mintLocal()

    expect(await readDocPreviewFile(grant, '.env')).toMatchObject({
      ok: false,
      reason: 'authorization-required'
    })
    expect(authorizeDocPreviewDirectory(grant.id, '.env')).toBe(true)
    expect(await readDocPreviewFile(grant, '.env')).toMatchObject({ ok: true })
  })

  it('refuses a symlink that leaves the folder, without naming the path', async () => {
    symlinkSync(join(workspace, '.env'), join(workspace, 'reports', 'leak.css'))
    const grant = mintLocal()

    const outcome = await readDocPreviewFile(grant, 'reports/leak.css')

    expect(outcome).toMatchObject({ ok: false, status: 404, reason: 'unreadable' })
    expect(outcome.ok ? '' : outcome.message).toBe('Not found')
  })

  it('answers a missing asset as not found, not with the errno text', async () => {
    const outcome = await readDocPreviewFile(mintLocal(), 'reports/missing.png')

    expect(outcome).toMatchObject({ ok: false, reason: 'unreadable', message: 'Not found' })
  })

  it('reads the change a reload asks for: nothing is cached', async () => {
    const grant = mintLocal()
    await readDocPreviewFile(grant, 'reports/a.css')
    writeFileSync(join(workspace, 'reports', 'a.css'), 'body { color: red }')

    const css = await readDocPreviewFile(grant, 'reports/a.css')

    expect(css.ok && css.bytes.toString('utf8')).toBe('body { color: red }')
  })
})
