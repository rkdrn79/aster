import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newFigureScene } from '../../../research-harness/research-figures-model.mjs'
import { FigureHostError } from './figure-host-errors'
import { sceneSha256 } from './figure-host-output'
import type { FigureHostRender } from './figure-host-render'
import { createFigureHostService } from './figure-host-service'

const RESULT: FigureHostRender = {
  png: new Uint8Array([137, 80, 78, 71]),
  widthPx: 702,
  heightPx: 432,
  print: new Uint8Array([137, 80]),
  printDpi: 150,
  lint: { png: new Uint8Array([7]), count: 2 },
  pdf: new Uint8Array([37, 80, 68, 70])
}

let project = ''
const cache = (): string => join(project, '.aster/cache/figures')
const scenePath = (): string => join(project, '.aster/figures/method.excalidraw')

async function readJson(file: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(file, 'utf8'))
}

function service(render: (text: string) => Promise<FigureHostRender>) {
  const rendered: string[] = []
  const host = createFigureHostService({
    projectRoots: () => [project],
    renderer: {
      render: (text) => {
        rendered.push(text)
        return render(text)
      },
      close: async () => undefined
    }
  })
  return {
    rendered,
    host,
    look: async () => {
      await host.tick()
      await host.idle()
    }
  }
}

const stampDesktop = (at = new Date()): Promise<void> =>
  writeFile(
    join(cache(), '.aster-renderer.json'),
    JSON.stringify({ renderer: 'aster-desktop', at: at.toISOString() })
  )

const request = (id: string, at = new Date()): Promise<void> =>
  writeFile(join(cache(), 'method.request.json'), JSON.stringify({ id, at: at.toISOString() }))

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), 'aster-figure-host-'))
  await mkdir(join(project, '.aster/figures'), { recursive: true })
  await mkdir(cache(), { recursive: true })
  await writeFile(
    join(project, '.aster/project.json'),
    JSON.stringify({ schemaVersion: 2, manuscript: { source: 'paper/main.tex', pdf: null } })
  )
  await writeFile(scenePath(), JSON.stringify(newFigureScene({ widthIn: 3.25, heightIn: 2 })))
})

afterEach(async () => {
  await rm(project, { recursive: true, force: true })
})

describe("the host's figure renderer", () => {
  it('draws a figure while the desktop is away, as the desktop would write it, marked a draft', async () => {
    const run = service(async () => RESULT)
    await run.look()
    const text = await readFile(scenePath(), 'utf8')
    expect(run.rendered).toEqual([text])
    const sidecar = await readJson(join(cache(), 'method.json'))
    expect(sidecar).toMatchObject({
      scene: '.aster/figures/method.excalidraw',
      sceneSha256: sceneSha256(text),
      widthPx: 702,
      heightPx: 432,
      print: '.aster/cache/figures/method.print.png',
      printDpi: 150,
      lint: '.aster/cache/figures/method.lint.png',
      lintFindings: 2,
      renderer: 'host',
      pdf: 'raster-draft'
    })
    expect([...(await readFile(join(project, '.aster/figures/method.pdf')))]).toEqual([
      37, 80, 68, 70
    ])
    expect(await readFile(join(cache(), '.gitignore'), 'utf8')).toBe('*\n')
    expect(await readJson(join(cache(), '.aster-host-renderer.json'))).toMatchObject({
      renderer: 'aster-host'
    })
    // Nothing changed: the next look draws nothing again.
    await run.look()
    expect(run.rendered).toHaveLength(1)
  })

  it('leaves scene changes and fresh requests to a desktop that is rendering', async () => {
    await stampDesktop()
    await request('a1b2c3d4')
    const run = service(async () => RESULT)
    await run.look()
    expect(run.rendered).toHaveLength(0)
    expect(await readdir(cache())).toContain('method.request.json')
  })

  it('answers a request the desktop has left unanswered, and leaves art director asks alone', async () => {
    await stampDesktop()
    await request('a1b2c3d4', new Date(Date.now() - 15_000))
    await writeFile(join(cache(), 'method.critic-request.json'), '{"slug":"method"}')
    const run = service(async () => RESULT)
    await run.look()
    expect(run.rendered).toHaveLength(1)
    const names = await readdir(cache())
    expect(names).not.toContain('method.request.json')
    expect(names).toContain('method.critic-request.json')
    expect((await readJson(join(cache(), 'method.json'))).renderer).toBe('host')
  })

  it("never writes over the desktop's render of the same version", async () => {
    const text = await readFile(scenePath(), 'utf8')
    await request('a1b2c3d4')
    const desktop = {
      sceneSha256: sceneSha256(text),
      widthPx: 702,
      heightPx: 432,
      renderer: 'background'
    }
    const run = service(async () => {
      // The desktop finishes first, while the host is still drawing.
      await writeFile(join(cache(), 'method.json'), JSON.stringify(desktop))
      return RESULT
    })
    await run.look()
    expect(run.rendered).toHaveLength(1)
    expect(await readJson(join(cache(), 'method.json'))).toEqual(desktop)
    await expect(readFile(join(project, '.aster/figures/method.pdf'))).rejects.toThrow()
  })

  it('says in the sidecar why it could not draw the version a request waits on', async () => {
    await request('a1b2c3d4')
    const run = service(async () => {
      throw new FigureHostError(
        'blank',
        'Aster drew nothing usable: the page came out blank',
        false
      )
    })
    await run.look()
    const text = await readFile(scenePath(), 'utf8')
    expect((await readJson(join(cache(), 'method.json'))).failure).toMatchObject({
      sceneSha256: sceneSha256(text),
      kind: 'blank',
      retryable: false,
      requestId: 'a1b2c3d4',
      renderer: 'host'
    })
    // A failure another try would repeat is not tried again unprompted.
    await writeFile(join(cache(), '.aster-host-renderer.json'), '{}')
    await run.look()
    expect(run.rendered).toHaveLength(1)
  })

  it("puts the person's hand edits back on what an agent wrote before drawing it", async () => {
    const scene = newFigureScene({ widthIn: 3.25, heightIn: 2 })
    scene.elements.push({
      id: 'enc',
      type: 'rectangle',
      x: 20,
      y: 20,
      width: 80,
      height: 40,
      isDeleted: false
    })
    await writeFile(scenePath(), JSON.stringify(scene))
    await mkdir(join(project, '.aster/figures/src'), { recursive: true })
    await writeFile(
      join(project, '.aster/figures/src/method.edits.json'),
      JSON.stringify({ version: 1, edits: [{ id: 'enc', set: { x: { from: 20, to: 60 } } }] })
    )
    const run = service(async () => RESULT)
    await run.look()
    const saved = JSON.parse(await readFile(scenePath(), 'utf8'))
    expect(saved.elements.find((element: { id: string }) => element.id === 'enc').x).toBe(60)
    expect(run.rendered).toEqual([await readFile(scenePath(), 'utf8')])
  })
})
