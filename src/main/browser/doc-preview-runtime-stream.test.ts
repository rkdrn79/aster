import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  callRuntimeEnvironment: vi.fn()
}))

vi.mock('../ipc/runtime-environments/runtime-environment-transport-routing', () => ({
  callRuntimeEnvironment: mocks.callRuntimeEnvironment
}))
vi.mock('../persistence', () => ({
  getCanonicalUserDataPath: () => '/user-data'
}))

import { docPreviewReadLimit, readDocPreviewFile } from './doc-preview-file-reader'
import {
  allowDocPreviewOversizeEntry,
  authorizeDocPreviewDirectory,
  mintDocPreviewGrant,
  revokeAllDocPreviewGrants
} from './doc-preview-grant-registry'
import {
  DOC_PREVIEW_CHUNK_BYTES,
  DOC_PREVIEW_MAX_ASSET_BYTES,
  DOC_PREVIEW_MAX_DOCUMENT_BYTES,
  DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES
} from '../../shared/doc-preview-limits'
import {
  DOC_PREVIEW_CHUNK_READS_PER_SERVER,
  resetDocPreviewRuntimeReadersForTests
} from './doc-preview-runtime-reader'

const MB = 1024 * 1024

function runtimeGrant(environmentId = 'env-1'): ReturnType<typeof mintDocPreviewGrant> {
  const grant = mintDocPreviewGrant({
    owner: {
      kind: 'runtime',
      environmentId,
      worktreeSelector: 'id:wt-1',
      worktreeRoot: '/srv/repo'
    },
    root: '/srv/repo/reports',
    entryRelativePath: 'index.html',
    browserPageId: 'page-1'
  })
  authorizeDocPreviewDirectory(grant.id, grant.entryRelativePath)
  return grant
}

type ServedFile = { size: number; fill: number; mimeType?: string }

/**
 * A server with ranged preview reads. Files are generated per range, so a 100 MB report costs
 * this test no 100 MB fixture; it counts calls and how many ranges are in flight at once.
 */
function rangedServer(files: Record<string, ServedFile>) {
  const stats = { chunkCalls: 0, inFlight: 0, maxInFlight: 0 }
  mocks.callRuntimeEnvironment.mockImplementation(
    async (_userData: string, _env: string, method: string, params: Record<string, unknown>) => {
      if (method !== 'files.readDocPreviewChunk') {
        throw new Error(`unexpected ${method}`)
      }
      const file = files[String(params.relativePath)]
      if (!file) {
        return { ok: false, error: { code: 'runtime_error', message: 'ENOENT' } }
      }
      stats.chunkCalls += 1
      stats.inFlight += 1
      stats.maxInFlight = Math.max(stats.maxInFlight, stats.inFlight)
      await new Promise((resolve) => setTimeout(resolve, 1))
      stats.inFlight -= 1
      const offset = Number(params.offset)
      const length = Math.max(0, Math.min(Number(params.length), file.size - offset))
      const bytes = Buffer.alloc(length, file.fill)
      return {
        ok: true,
        result: {
          contentBase64: bytes.toString('base64'),
          bytesRead: length,
          eof: offset + length >= file.size,
          size: file.size,
          mtimeMs: 10,
          ctimeMs: 10,
          ...(file.mimeType ? { mimeType: file.mimeType } : {})
        }
      }
    }
  )
  return stats
}

beforeEach(() => {
  mocks.callRuntimeEnvironment.mockReset()
  revokeAllDocPreviewGrants()
  resetDocPreviewRuntimeReadersForTests()
})

describe('preview limits', () => {
  it('caps the document at 100 MB and what it loads at 200 MB', () => {
    const grant = runtimeGrant()
    expect(DOC_PREVIEW_MAX_DOCUMENT_BYTES).toBe(100 * MB)
    expect(DOC_PREVIEW_MAX_ASSET_BYTES).toBe(200 * MB)
    expect(docPreviewReadLimit(grant, 'index.html')).toBe(100 * MB)
    expect(docPreviewReadLimit(grant, 'data/rows.json')).toBe(200 * MB)
    expect(docPreviewReadLimit(grant, 'vendor/plotly.min.js')).toBe(200 * MB)
    expect(docPreviewReadLimit(grant, 'fig/attention.png')).toBe(200 * MB)
    // A page the document frames is a document too.
    expect(docPreviewReadLimit(grant, 'appendix/table.HTML')).toBe(100 * MB)
  })

  it('lifts only the opened document, and only to the ceiling, after Open anyway', () => {
    const grant = runtimeGrant()
    expect(allowDocPreviewOversizeEntry(grant.id)).toBe(true)
    expect(docPreviewReadLimit(grant, 'index.html')).toBe(DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES)
    expect(docPreviewReadLimit(grant, 'data/rows.json')).toBe(200 * MB)
    expect(allowDocPreviewOversizeEntry('f'.repeat(32))).toBe(false)
  })
})

describe('ranged reads from a paired server', () => {
  it('streams a large report in ranges, at most three in flight, reporting progress', async () => {
    const size = 5 * MB + 123
    const stats = rangedServer({ 'reports/index.html': { size, fill: 0x61 } })
    const progress: [number, number][] = []

    const outcome = await readDocPreviewFile(runtimeGrant(), 'index.html', {
      onProgress: (loaded, total) => progress.push([loaded, total])
    })

    expect(outcome).toMatchObject({ ok: true, contentType: 'text/html; charset=utf-8' })
    expect(outcome.ok && outcome.bytes.length).toBe(size)
    expect(stats.chunkCalls).toBe(Math.ceil(size / DOC_PREVIEW_CHUNK_BYTES))
    expect(stats.maxInFlight).toBe(DOC_PREVIEW_CHUNK_READS_PER_SERVER)
    expect(DOC_PREVIEW_CHUNK_READS_PER_SERVER).toBe(3)
    expect(progress.at(-1)).toEqual([size, size])
    // No single reply carries the report: every range stays under one chunk.
    for (const call of mocks.callRuntimeEnvironment.mock.calls) {
      expect(call[3]).toMatchObject({ length: DOC_PREVIEW_CHUNK_BYTES })
    }
  })

  it('keeps one window per server across every preview reading from it', async () => {
    const stats = rangedServer({
      'reports/index.html': { size: 4 * MB, fill: 0x61 },
      'reports/data/rows.json': { size: 4 * MB, fill: 0x62 }
    })
    const grant = runtimeGrant()
    const other = runtimeGrant()

    const outcomes = await Promise.all([
      readDocPreviewFile(grant, 'index.html'),
      readDocPreviewFile(other, 'data/rows.json')
    ])

    expect(outcomes.every((outcome) => outcome.ok)).toBe(true)
    expect(stats.maxInFlight).toBe(3)
  })

  it('answers a report past the cap with its size after one range', async () => {
    const stats = rangedServer({ 'reports/index.html': { size: 120 * MB, fill: 0x61 } })

    const outcome = await readDocPreviewFile(runtimeGrant(), 'index.html')

    expect(outcome).toMatchObject({
      ok: false,
      status: 413,
      reason: 'too-large',
      sizeBytes: 120 * MB,
      limitBytes: 100 * MB
    })
    expect(stats.chunkCalls).toBe(1)
  })

  it('reads the same report in full once the reader chose Open anyway', async () => {
    const size = 100 * MB + 1
    const stats = rangedServer({ 'reports/index.html': { size, fill: 0x61 } })
    const grant = runtimeGrant()
    allowDocPreviewOversizeEntry(grant.id)

    const outcome = await readDocPreviewFile(grant, 'index.html')

    expect(outcome.ok && outcome.bytes.length).toBe(size)
    expect(stats.maxInFlight).toBeLessThanOrEqual(3)
  })

  it('serves a typed binary asset as bytes and refuses an untyped one from its first range', async () => {
    const stats = rangedServer({
      'reports/fig.png': { size: 2 * MB, fill: 0, mimeType: 'image/png' },
      'reports/weights.bin': { size: 8 * MB, fill: 0 }
    })
    const grant = runtimeGrant()

    expect(await readDocPreviewFile(grant, 'fig.png')).toMatchObject({
      ok: true,
      contentType: 'image/png'
    })
    const callsBefore = stats.chunkCalls
    expect(await readDocPreviewFile(grant, 'weights.bin')).toMatchObject({
      ok: false,
      status: 415,
      reason: 'unsupported-asset'
    })
    expect(stats.chunkCalls - callsBefore).toBe(1)
  })
})
