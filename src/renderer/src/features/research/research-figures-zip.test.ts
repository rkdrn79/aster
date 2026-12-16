import { unzipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import type { FigureDownloadItem } from './research-figure-download'

vi.mock('sonner', () => ({
  toast: { loading: vi.fn(), dismiss: vi.fn(), message: vi.fn(), error: vi.fn() }
}))
vi.mock('@/lib/image-save-copy', () => ({ saveBlobToComputer: vi.fn() }))
const readProjectBytes = vi.hoisted(() => vi.fn())
vi.mock('./research-project-images', () => ({ readProjectBytes }))

import { buildFigureZip, planFigureZip, zipStoresRaw } from './research-figures-zip'

const item = (
  format: FigureDownloadItem['format'],
  fileName: string,
  extra: Partial<FigureDownloadItem> = {}
): FigureDownloadItem => ({
  format,
  path: `.aster/figures/${fileName}`,
  fileName,
  available: true,
  ...extra
})

const owner = { hostId: 'local', workspaceId: 'w', workspacePath: '/p' }

describe('figure archive', () => {
  it('plans what exists, names files as a download does, and leaves out server drafts', () => {
    const plan = planFigureZip({
      figures: [
        {
          slug: 'method',
          items: [
            item('png', 'method.png'),
            item('print', 'method-150dpi.png', { available: false }),
            item('pdf', 'method.pdf', { rasterDraft: true }),
            item('source', 'method.excalidraw')
          ]
        }
      ],
      plots: [{ slug: 'acc', items: [item('png', 'acc.png'), item('pdf', 'acc.pdf')] }],
      others: [{ folder: 'paper/figures', name: 'old.pdf' }]
    })
    expect(plan.files.map((file) => file.name)).toEqual([
      'method.png',
      'method.excalidraw',
      'acc.png',
      'acc.pdf',
      'old.pdf'
    ])
    expect(plan.skippedDrafts).toBe(1)
    expect(plan.files.at(-1)?.path).toBe('paper/figures/old.pdf')
  })

  it('keeps a second file of the same name by prefixing its folder', () => {
    const plan = planFigureZip({
      figures: [{ slug: 'a', items: [item('png', 'a.png')] }],
      plots: [],
      others: [{ folder: 'paper/figures', name: 'a.png' }]
    })
    expect(plan.files.map((file) => file.name)).toEqual(['a.png', 'paper-figures-a.png'])
  })

  it('stores pictures and PDFs as they are and compresses text', () => {
    expect(zipStoresRaw('a.PNG')).toBe(true)
    expect(zipStoresRaw('a.pdf')).toBe(true)
    expect(zipStoresRaw('a.svg')).toBe(false)
    expect(zipStoresRaw('a.excalidraw')).toBe(false)
  })

  it('writes an archive that unzips to the same bytes, in order, with progress', async () => {
    const bytes = new Map([
      ['p/a.png', new Uint8Array([1, 2, 3])],
      ['p/b.svg', new TextEncoder().encode('<svg></svg>'.repeat(50))]
    ])
    readProjectBytes.mockImplementation(async (_owner: unknown, path: string) => bytes.get(path))
    const progress: number[] = []
    const blob = await buildFigureZip(
      owner,
      [
        { name: 'a.png', path: 'p/a.png' },
        { name: 'b.svg', path: 'p/b.svg' }
      ],
      { signal: new AbortController().signal, onProgress: (done) => progress.push(done) }
    )
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    expect(Object.keys(files)).toEqual(['a.png', 'b.svg'])
    expect([...files['a.png']]).toEqual([1, 2, 3])
    expect(files['b.svg']).toEqual(bytes.get('p/b.svg'))
    expect(progress).toEqual([1, 2])
  })

  it('stops between files when cancelled', async () => {
    readProjectBytes.mockResolvedValue(new Uint8Array([1]))
    const controller = new AbortController()
    const run = buildFigureZip(owner, [{ name: 'a.png', path: 'a.png' }], {
      signal: controller.signal,
      onProgress: () => undefined
    })
    controller.abort()
    await expect(run).rejects.toThrow()
  })
})
