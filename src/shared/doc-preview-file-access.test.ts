import { afterEach, describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import {
  DOC_PREVIEW_PATH_AUTHORIZATION_ERROR,
  DocPreviewFileTooLargeError,
  readAuthorizedDocPreviewChunk,
  readAuthorizedDocPreviewFile
} from './doc-preview-file-access'
import { DOC_PREVIEW_CHUNK_MAX_BYTES, DOC_PREVIEW_MAX_DOCUMENT_BYTES } from './doc-preview-limits'

const fixtureRoots: string[] = []

async function createFixture(): Promise<{
  workspace: string
  entry: string
  docs: string
  assets: string
}> {
  const fixture = await mkdtemp(join(tmpdir(), 'orca-doc-preview-access-'))
  fixtureRoots.push(fixture)
  const workspace = join(fixture, 'workspace')
  const docs = join(workspace, 'docs')
  const assets = join(workspace, 'assets')
  await Promise.all([mkdir(docs, { recursive: true }), mkdir(assets, { recursive: true })])
  const entry = join(docs, 'index.html')
  await writeFile(entry, '<h1>entry</h1>')
  return { workspace, entry, docs, assets }
}

afterEach(async () => {
  await Promise.all(
    fixtureRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  )
})

describe('readAuthorizedDocPreviewFile', () => {
  it('reads the entry file without granting its containing directory', async () => {
    const fixture = await createFixture()

    await expect(
      readAuthorizedDocPreviewFile({
        boundaryPath: fixture.workspace,
        entryPath: fixture.entry,
        implicitRootPath: null,
        authorizedRootPaths: [],
        targetPath: fixture.entry,
        maxTextBytes: 1024,
        maxBinaryBytes: 1024
      })
    ).resolves.toEqual({ content: '<h1>entry</h1>', isBinary: false })
  })

  it('reads a file only after its canonical directory is authorized', async () => {
    const fixture = await createFixture()
    const asset = join(fixture.assets, 'app.js')
    await writeFile(asset, 'console.log(1)')
    const request = {
      boundaryPath: fixture.workspace,
      entryPath: fixture.entry,
      implicitRootPath: null,
      authorizedRootPaths: [] as string[],
      targetPath: asset,
      maxTextBytes: 1024,
      maxBinaryBytes: 1024
    }

    await expect(readAuthorizedDocPreviewFile(request)).rejects.toThrow(
      DOC_PREVIEW_PATH_AUTHORIZATION_ERROR
    )
    await expect(
      readAuthorizedDocPreviewFile({ ...request, authorizedRootPaths: [fixture.assets] })
    ).resolves.toEqual({ content: 'console.log(1)', isBinary: false })
  })

  it('rejects an authorized-directory symlink that resolves outside the workspace', async () => {
    const fixture = await createFixture()
    const outside = join(fixture.workspace, '..', 'outside')
    await mkdir(outside)
    await writeFile(join(outside, 'secret.txt'), 'secret')
    const linked = join(fixture.assets, 'linked')
    await symlink(outside, linked, process.platform === 'win32' ? 'junction' : 'dir')

    await expect(
      readAuthorizedDocPreviewFile({
        boundaryPath: fixture.workspace,
        entryPath: fixture.entry,
        implicitRootPath: fixture.docs,
        authorizedRootPaths: [fixture.assets],
        targetPath: join(linked, 'secret.txt'),
        maxTextBytes: 1024,
        maxBinaryBytes: 1024
      })
    ).rejects.toThrow(DOC_PREVIEW_PATH_AUTHORIZATION_ERROR)
  })

  it('does not let an implicit nested root canonicalize into whole-workspace authority', async () => {
    const fixture = await createFixture()
    const rootEntry = join(fixture.workspace, 'index.html')
    const secret = join(fixture.workspace, 'secret.txt')
    await writeFile(rootEntry, '<h1>entry</h1>')
    await writeFile(secret, 'secret')
    const linkedRoot = join(fixture.workspace, 'linked-root')
    await symlink(fixture.workspace, linkedRoot, process.platform === 'win32' ? 'junction' : 'dir')

    await expect(
      readAuthorizedDocPreviewFile({
        boundaryPath: fixture.workspace,
        entryPath: join(linkedRoot, 'index.html'),
        implicitRootPath: linkedRoot,
        authorizedRootPaths: [],
        targetPath: secret,
        maxTextBytes: 1024,
        maxBinaryBytes: 1024
      })
    ).rejects.toThrow(DOC_PREVIEW_PATH_AUTHORIZATION_ERROR)
  })

  // Why the skip: FIFOs are a POSIX shape; Windows has no mkfifo and no equivalent hazard here.
  it.skipIf(process.platform === 'win32')(
    'refuses a writer-less FIFO instead of blocking the open forever',
    async () => {
      const fixture = await createFixture()
      const fifo = join(fixture.assets, 'pipe')
      await promisify(execFile)('mkfifo', [fifo])

      // Without O_NONBLOCK this open never returns, so the timeout itself is the regression oracle.
      await expect(
        readAuthorizedDocPreviewFile({
          boundaryPath: fixture.workspace,
          entryPath: fixture.entry,
          implicitRootPath: null,
          authorizedRootPaths: [fixture.assets],
          targetPath: fifo,
          maxTextBytes: 1024,
          maxBinaryBytes: 1024
        })
      ).rejects.toThrow(DOC_PREVIEW_PATH_AUTHORIZATION_ERROR)
    }
  )

  it('returns typed binary bytes and enforces the read cap', async () => {
    const fixture = await createFixture()
    const image = join(fixture.assets, 'logo.png')
    await writeFile(image, Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    const request = {
      boundaryPath: fixture.workspace,
      entryPath: fixture.entry,
      implicitRootPath: fixture.docs,
      authorizedRootPaths: [fixture.assets],
      targetPath: image,
      maxTextBytes: 1024,
      maxBinaryBytes: 4
    }

    await expect(readAuthorizedDocPreviewFile(request)).resolves.toEqual({
      content: Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64'),
      isBinary: true,
      mimeType: 'image/png'
    })
    await expect(readAuthorizedDocPreviewFile({ ...request, maxBinaryBytes: 3 })).rejects.toThrow(
      'file_too_large'
    )
  })

  it.each([
    { extension: '.woff', mimeType: 'font/woff' },
    { extension: '.WOFF2', mimeType: 'font/woff2' },
    { extension: '.ttf', mimeType: 'font/ttf' },
    { extension: '.otf', mimeType: 'font/otf' }
  ])(
    'serves authorized $extension fonts within the binary read cap',
    async ({ extension, mimeType }) => {
      const fixture = await createFixture()
      const font = join(fixture.assets, `typeface${extension}`)
      const bytes = Buffer.from([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01, 0x00, 0x00])
      await writeFile(font, bytes)
      const request = {
        boundaryPath: fixture.workspace,
        entryPath: fixture.entry,
        implicitRootPath: fixture.docs,
        authorizedRootPaths: [fixture.assets],
        targetPath: font,
        maxTextBytes: 1,
        maxBinaryBytes: bytes.length
      }

      await expect(readAuthorizedDocPreviewFile(request)).resolves.toEqual({
        content: bytes.toString('base64'),
        isBinary: true,
        mimeType
      })
      await expect(
        readAuthorizedDocPreviewFile({ ...request, authorizedRootPaths: [] })
      ).rejects.toThrow(DOC_PREVIEW_PATH_AUTHORIZATION_ERROR)
      await expect(
        readAuthorizedDocPreviewFile({ ...request, maxBinaryBytes: bytes.length - 1 })
      ).rejects.toThrow('file_too_large')
    }
  )
})

describe('readAuthorizedDocPreviewFile limits', () => {
  // Why: a research report with inline plot data used to stop at 10 MB.
  it('reads a 15 MB document under the 100 MB document cap', async () => {
    const fixture = await createFixture()
    const report = join(fixture.docs, 'report.html')
    await writeFile(report, Buffer.alloc(15 * 1024 * 1024, 0x61))

    const file = await readAuthorizedDocPreviewFile({
      boundaryPath: fixture.workspace,
      entryPath: report,
      implicitRootPath: null,
      authorizedRootPaths: [],
      targetPath: report,
      maxTextBytes: DOC_PREVIEW_MAX_DOCUMENT_BYTES,
      maxBinaryBytes: DOC_PREVIEW_MAX_DOCUMENT_BYTES
    })
    expect(file.content.length).toBe(15 * 1024 * 1024)
  })

  it('names the size of a file past the cap, in the error older desktops match on', async () => {
    const fixture = await createFixture()
    await writeFile(fixture.entry, Buffer.alloc(4096, 0x61))

    const read = readAuthorizedDocPreviewFile({
      boundaryPath: fixture.workspace,
      entryPath: fixture.entry,
      implicitRootPath: null,
      authorizedRootPaths: [],
      targetPath: fixture.entry,
      maxTextBytes: 1024,
      maxBinaryBytes: 1024
    })
    await expect(read).rejects.toBeInstanceOf(DocPreviewFileTooLargeError)
    await expect(read).rejects.toMatchObject({ message: 'file_too_large', size: 4096 })
  })
})

describe('readAuthorizedDocPreviewChunk', () => {
  async function chunkFixture(): Promise<Awaited<ReturnType<typeof createFixture>>> {
    const fixture = await createFixture()
    await writeFile(fixture.entry, Buffer.from('0123456789'))
    return fixture
  }

  function range(
    fixture: Awaited<ReturnType<typeof createFixture>>,
    offset: number,
    length: number
  ) {
    return {
      boundaryPath: fixture.workspace,
      entryPath: fixture.entry,
      implicitRootPath: null,
      authorizedRootPaths: [] as string[],
      targetPath: fixture.entry,
      offset,
      length
    }
  }

  it('reads one range with the size and version of the whole file', async () => {
    const fixture = await chunkFixture()

    const head = await readAuthorizedDocPreviewChunk(range(fixture, 0, 4))
    const tail = await readAuthorizedDocPreviewChunk(range(fixture, 8, 4))

    expect(head.bytes.toString()).toBe('0123')
    expect(head).toMatchObject({ size: 10, eof: false })
    expect(tail.bytes.toString()).toBe('89')
    expect(tail).toMatchObject({ size: 10, eof: true, mtimeMs: head.mtimeMs })
    expect(head.mimeType).toBeUndefined()
  })

  it('checks the same authority as a whole read', async () => {
    const fixture = await chunkFixture()
    const asset = join(fixture.assets, 'rows.json')
    await writeFile(asset, '[1,2,3]')

    await expect(
      readAuthorizedDocPreviewChunk({ ...range(fixture, 0, 4), targetPath: asset })
    ).rejects.toThrow(DOC_PREVIEW_PATH_AUTHORIZATION_ERROR)
    await expect(
      readAuthorizedDocPreviewChunk({
        ...range(fixture, 0, 4),
        targetPath: asset,
        authorizedRootPaths: [fixture.assets]
      })
    ).resolves.toMatchObject({ size: 7 })
  })

  it('refuses a range longer than one reply may carry', async () => {
    const fixture = await chunkFixture()

    await expect(
      readAuthorizedDocPreviewChunk(range(fixture, 0, DOC_PREVIEW_CHUNK_MAX_BYTES + 1))
    ).rejects.toThrow(RangeError)
    await expect(readAuthorizedDocPreviewChunk(range(fixture, -1, 4))).rejects.toThrow(RangeError)
  })
})
