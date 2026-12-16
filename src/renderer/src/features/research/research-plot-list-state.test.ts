// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = vi.hoisted(() => new Map<string, string | Uint8Array>())
const reads = vi.hoisted((): string[] => [])

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock('./research-figures-store', () => ({ refreshFigureList: vi.fn(async () => undefined) }))
vi.mock('./research-figure-publish', () => ({
  FigurePublishConflict: class extends Error {},
  publishFigureCopy: vi.fn(async () => ({ pdf: 'paper/figures/flow.pdf', undo: async () => {} })),
  toastPublished: vi.fn(),
  toastPublishConflict: vi.fn()
}))
vi.mock('./research-project-files', () => {
  const read = (path: string): string | Uint8Array => {
    reads.push(path)
    const value = files.get(path)
    if (value === undefined) {
      throw new Error(`ENOENT: ${path}`)
    }
    return value
  }
  return {
    base64ToBytes: (content: string) => Uint8Array.from(Buffer.from(content, 'base64')),
    projectAbsolutePath: (owner: { workspacePath: string }, path: string) =>
      `${owner.workspacePath}/${path}`,
    readProjectText: async (_owner: unknown, path: string) => String(read(path)),
    readProjectFile: async (_owner: unknown, path: string) => {
      const value = read(path)
      return typeof value === 'string'
        ? { isBinary: false, content: value }
        : { isBinary: true, content: Buffer.from(value).toString('base64'), mimeType: 'image/png' }
    }
  }
})

import { createHash } from 'node:crypto'
import { publishPlot, usePlotState } from './research-plot-files'
import { readPlotListState, usePlotListState } from './research-plot-list-state'

const owner = { hostId: 'local', workspaceId: 'w', workspacePath: '/p' }
const SCRIPT = 'import aster_plot as ap\nap.figure()\n'
const SCRIPT_SHA = createHash('sha256').update(SCRIPT).digest('hex')
const folder = '.aster/figures'
const paths = {
  script: `${folder}/src/flow.plot.py`,
  manifest: `${folder}/flow.plot.json`,
  png: `${folder}/flow.png`
}
const plot = { slug: 'flow', folder, script: true, manifest: true, svg: true, pdf: true, png: true }

beforeEach(() => {
  files.clear()
  reads.length = 0
  files.set(paths.script, SCRIPT)
  files.set(
    paths.manifest,
    JSON.stringify({
      kind: 'aster-plot',
      version: 1,
      slug: 'flow',
      sourceSha256: SCRIPT_SHA,
      size: { widthIn: 3.25, heightIn: 1.6 },
      findings: { errors: [], warnings: [], notes: [] }
    })
  )
  files.set(paths.png, new Uint8Array([137, 80, 78, 71]))
})

describe('plot list state', () => {
  it('reads a preview of 1 MB or less with the script and manifest', async () => {
    const state = await readPlotListState(owner, plot, '1000000:5')
    expect(state.png).toMatch(/^data:image\/png;base64,/)
    expect(state.run).toBe('current')
    expect(reads.sort()).toEqual([paths.manifest, paths.png, paths.script].sort())
  })

  it('skips a preview over 1 MB but keeps the run and the script hash for its badges', async () => {
    const state = await readPlotListState(owner, plot, '2690045:5')
    expect(state.png).toBeNull()
    expect(state.run).toBe('current')
    expect(state.scriptSha256).toBe(SCRIPT_SHA)
    expect(reads).not.toContain(paths.png)
  })

  it('reads nothing until the entry is wanted, and keeps its own cache apart from the opened plot', async () => {
    const signatures = { [paths.png]: '2690045:5', [paths.script]: '40:1', [paths.manifest]: '9:1' }
    const list = renderHook(
      ({ wanted }) => usePlotListState(owner, { ...plot, slug: 'flow' }, signatures, wanted),
      { initialProps: { wanted: false } }
    )
    await Promise.resolve()
    expect(reads).toEqual([])
    list.rerender({ wanted: true })
    await waitFor(() => expect(list.result.current?.run).toBe('current'))
    expect(list.result.current?.png).toBeNull()
    expect(reads).not.toContain(paths.png)

    const opened = renderHook(() => usePlotState(owner, plot, signatures))
    await waitFor(() => expect(opened.result.current?.png).toMatch(/^data:image\/png/))
    expect(reads).toContain(paths.png)
  })

  it('publishes without reading the preview', async () => {
    await publishPlot({ owner, plot, manuscript: 'paper/main.tex' })
    expect(reads).not.toContain(paths.png)
  })
})
