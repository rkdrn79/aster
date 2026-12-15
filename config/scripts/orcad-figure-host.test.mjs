// The figure renderer as orcad ships it: the worker bundle, resvg's WASM and the fonts staged into a
// folder, then a real kit figure drawn through a worker thread under plain Node, as on a server.
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { afterAll, beforeAll, expect, it } from 'vitest'
import {
  ORCAD_FIGURE_HOST_ASSET_SOURCES,
  ORCAD_FIGURE_HOST_FONTS_DIR,
  ORCAD_FIGURE_HOST_WASM,
  ORCAD_FIGURE_HOST_WORKER_ENTRY
} from '../../src/shared/orcad-artifacts.ts'
import { stageOrcadFigureHost } from './orcad-figure-host.mjs'

const root = join(import.meta.dirname, '..', '..')
const directory = mkdtempSync(join(tmpdir(), 'orcad-figure-host-'))
const stage = join(directory, 'slot')
let worker = null

function pngSize(bytes) {
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

function render(sceneText) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1e9)
    const onMessage = (reply) => {
      if (reply.id === id) {
        worker.off('message', onMessage)
        resolve(reply)
      }
    }
    worker.on('message', onMessage)
    worker.once('error', reject)
    worker.postMessage({ id, sceneText })
  })
}

/** A double-column figure the kit draws (a transformer block): boxes, arrows and labels. */
async function kitScene() {
  const file = join(directory, 'method.excalidraw')
  const { newFigureScene } = await import('../../src/research-harness/research-figures-model.mjs')
  writeFileSync(file, JSON.stringify(newFigureScene({ widthIn: 6.75, heightIn: 3 })))
  const { openFigure } = await import('../../src/research-harness/research-figures-kit.mjs')
  const figure = await openFigure(file)
  figure.style('neutral')
  figure.template('transformer', { id: 'block', x: 24, y: 24 })
  await figure.save()
  return readFileSync(file, 'utf8')
}

beforeAll(async () => {
  await stageOrcadFigureHost(root, stage)
  worker = new Worker(join(stage, ORCAD_FIGURE_HOST_WORKER_ENTRY), {
    workerData: {
      wasmPath: join(stage, ...ORCAD_FIGURE_HOST_WASM.split('/')),
      fontsDir: join(stage, ...ORCAD_FIGURE_HOST_FONTS_DIR.split('/'))
    },
    resourceLimits: { maxOldGenerationSizeMb: 512 }
  })
}, 120_000)

afterAll(async () => {
  await worker?.terminate()
  rmSync(directory, { recursive: true, force: true })
})

it('stages every declared asset, each a real file', () => {
  for (const asset of ORCAD_FIGURE_HOST_ASSET_SOURCES) {
    expect(readFileSync(join(stage, ...asset.filename.split('/'))).length).toBeGreaterThan(100)
  }
  expect(readdirSync(join(stage, ORCAD_FIGURE_HOST_FONTS_DIR)).sort()).toEqual(
    ORCAD_FIGURE_HOST_ASSET_SOURCES.filter((asset) =>
      asset.filename.startsWith(`${ORCAD_FIGURE_HOST_FONTS_DIR}/`)
    )
      .map((asset) => asset.filename.slice(ORCAD_FIGURE_HOST_FONTS_DIR.length + 1))
      .sort()
  )
})

it('draws a kit figure under plain Node: preview, print size, draft PDF', async () => {
  const reply = await render(await kitScene())
  expect(reply.ok, JSON.stringify(reply.error)).toBe(true)
  const { result } = reply
  expect(pngSize(Buffer.from(result.png))).toEqual({ width: 1458, height: 648 })
  expect({ width: result.widthPx, height: result.heightPx }).toEqual({ width: 1458, height: 648 })
  expect(pngSize(Buffer.from(result.print))).toEqual({ width: 1013, height: 450 })
  expect(result.printDpi).toBe(150)
  expect(Buffer.from(result.pdf).subarray(0, 8).toString('latin1')).toBe('%PDF-1.4')
  expect(Buffer.from(result.pdf).toString('latin1')).toMatch(/\/MediaBox \[0 0 486 216\]/)
}, 60_000)

it('says a file that does not open is invalid, and a lost drawing is blank, not a picture', async () => {
  const broken = await render('{"elements": [ {"id": ')
  expect(broken).toMatchObject({ ok: false, error: { kind: 'invalid', retryable: false } })
  const { newFigureScene } = await import('../../src/research-harness/research-figures-model.mjs')
  const scene = newFigureScene({ widthIn: 3.25, heightIn: 2 })
  // Drawn, but entirely off the page: the export holds only white.
  scene.elements.push({
    id: 'far',
    type: 'rectangle',
    x: 100_000,
    y: 100_000,
    width: 40,
    height: 40,
    strokeColor: '#000000',
    backgroundColor: 'transparent',
    isDeleted: false
  })
  const blank = await render(JSON.stringify(scene))
  expect(blank).toMatchObject({ ok: false, error: { kind: 'blank', retryable: false } })
  expect(blank.error.message).toMatch(/^Aster drew nothing usable: the page came out blank/)
}, 60_000)
