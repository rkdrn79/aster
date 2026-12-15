// `figures preview` when Aster could not draw the scene: it reports why at once (the sidecar's
// `failure`) instead of waiting out the clock, and tells a failure of its own request from an old one.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { figureElement, newFigureScene } from './research-figures-model.mjs'
import { encodePng } from './research-figures-png.mjs'
import { renderFailure } from './research-figures-preview.mjs'

const cli = path.join(import.meta.dirname, 'cli.mjs')

async function withProject(run) {
  const project = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-figures-preview-')))
  try {
    await mkdir(path.join(project, '.aster/cache/figures'), { recursive: true })
    await writeFile(
      path.join(project, '.aster/project.json'),
      JSON.stringify({ schemaVersion: 2, manuscript: { source: 'paper/main.tex', pdf: null } })
    )
    await mkdir(path.join(project, 'paper/figures'), { recursive: true })
    await run(project)
  } finally {
    await rm(project, { recursive: true, force: true })
  }
}

function harness(project, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args, '--project', project, '--json'], {
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.on('error', reject)
    child.on('close', (code) => resolve({ code, result: JSON.parse(stdout) }))
  })
}

const stampNow = (cache) =>
  writeFile(
    path.join(cache, '.aster-renderer.json'),
    JSON.stringify({ renderer: 'aster-desktop', at: new Date().toISOString() })
  )

test('a failure counts when a retry would not help, or when it answers this very request', () => {
  const failure = { sceneSha256: 'abc', message: 'blank', retryable: false }
  assert.equal(renderFailure({ failure }, 'abc', 'r1'), failure)
  assert.equal(renderFailure({ failure }, 'other', 'r1'), null, 'another version of the scene')
  assert.equal(renderFailure({}, 'abc', 'r1'), null)
  const slow = { sceneSha256: 'abc', message: 'timed out', retryable: true, requestId: 'r0' }
  assert.equal(renderFailure({ failure: slow }, 'abc', 'r1'), null, 'an old one a retry may cure')
  assert.equal(
    renderFailure({ failure: { ...slow, requestId: 'r1' } }, 'abc', 'r1')?.message,
    'timed out'
  )
})

test('figures preview says at once why Aster could not draw the scene', async () => {
  await withProject(async (project) => {
    const text = JSON.stringify(newFigureScene({ widthIn: 3.25, heightIn: 2 }))
    await writeFile(path.join(project, 'paper/figures/method.excalidraw'), text)
    const cache = path.join(project, '.aster/cache/figures')
    await stampNow(cache)
    const sha = createHash('sha256').update(text).digest('hex')
    await writeFile(
      path.join(cache, 'method.json'),
      JSON.stringify({
        sceneSha256: 'older',
        widthPx: 702,
        heightPx: 432,
        renderedAt: 't',
        failure: {
          sceneSha256: sha,
          message: 'Aster drew nothing usable: the page came out blank',
          kind: 'blank',
          retryable: false,
          at: 't'
        }
      })
    )
    const started = Date.now()
    const failed = await harness(project, ['figures', 'preview', '--wait', '30'])
    assert.ok(Date.now() - started < 10_000, 'does not wait out the clock')
    assert.equal(failed.code, 1)
    assert.equal(failed.result.error.code, 'preview_failed')
    assert.match(
      failed.result.error.message,
      /^Aster could not draw method: Aster drew nothing usable/
    )
    assert.match(failed.result.error.message, /Do not judge the figure from any older preview/)
  })
})

test('a retryable failure waits for the retry this request asked for, then reports it', async () => {
  await withProject(async (project) => {
    const text = JSON.stringify(newFigureScene({ widthIn: 3.25, heightIn: 2 }))
    await writeFile(path.join(project, 'paper/figures/method.excalidraw'), text)
    const cache = path.join(project, '.aster/cache/figures')
    await stampNow(cache)
    const sha = createHash('sha256').update(text).digest('hex')
    const failure = (requestId) => ({
      sceneSha256: sha,
      message: 'the host answered too slowly',
      kind: 'timeout',
      retryable: true,
      at: 't',
      ...(requestId ? { requestId } : {})
    })
    await writeFile(path.join(cache, 'method.json'), JSON.stringify({ failure: failure() }))
    // Aster picks the request up, retries, and answers it with the request's own id.
    const answer = (async () => {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const names = await readdir(cache)
        if (names.includes('method.request.json')) {
          const request = JSON.parse(
            await readFile(path.join(cache, 'method.request.json'), 'utf8')
          )
          assert.equal(request.sceneSha256, sha)
          assert.match(request.id, /^[0-9a-f]{8}$/)
          await writeFile(
            path.join(cache, 'method.json'),
            JSON.stringify({ failure: failure(request.id) })
          )
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    })()
    const failed = await harness(project, ['figures', 'preview', '--wait', '20'])
    await answer
    assert.equal(failed.code, 1)
    assert.equal(failed.result.error.code, 'preview_failed')
    assert.match(failed.result.error.message, /the host answered too slowly/)
    assert.match(
      failed.result.error.message,
      /This may pass: run figures preview --figure method once more/
    )
  })
})

test('with Aster away the miss keeps the agent working and names the older preview', async () => {
  await withProject(async (project) => {
    const text = JSON.stringify(newFigureScene({ widthIn: 3.25, heightIn: 2 }))
    await writeFile(path.join(project, 'paper/figures/method.excalidraw'), text)
    const cache = path.join(project, '.aster/cache/figures')
    await writeFile(
      path.join(cache, 'method.json'),
      JSON.stringify({ sceneSha256: 'older', renderedAt: '2026-12-08T12:55:46.240Z' })
    )
    const away = await harness(project, ['figures', 'preview', '--wait', '0.3'])
    assert.equal(away.result.error.code, 'preview_unavailable')
    const message = away.result.error.message
    assert.match(message, /it is not connected to this project right now/)
    assert.match(message, /request for this version is waiting/)
    assert.match(message, /older preview of method exists \(rendered 2026-12-08T12:55:46\.240Z\)/)
    assert.match(message, /figures check .* figures show .* figures critique/)
    assert.match(
      await readFile(path.join(cache, 'method.request.json'), 'utf8'),
      /"id":"[0-9a-f]{8}"/
    )
  })
})

/** The preview a connected Aster wrote for this scene text: a full-size white page, or with ink. */
async function writePreview(project, name, text, { ink = false } = {}) {
  const cache = path.join(project, '.aster/cache/figures')
  await stampNow(cache)
  const sha = createHash('sha256').update(text).digest('hex')
  await writeFile(
    path.join(cache, `${name}.json`),
    JSON.stringify({ sceneSha256: sha, widthPx: 702, heightPx: 432, renderedAt: 't' })
  )
  const pixels = Buffer.alloc(702 * 432 * 3, 255)
  if (ink) {
    pixels.fill(0, 3000, 3600)
  }
  await writeFile(path.join(cache, `${name}.png`), encodePng(702, 432, pixels))
}

test('a figure with nothing drawn yet previews as a white page, with a note and no warning', async () => {
  await withProject(async (project) => {
    const text = JSON.stringify(newFigureScene({ widthIn: 3.25, heightIn: 2 }))
    await writeFile(path.join(project, 'paper/figures/method.excalidraw'), text)
    await writePreview(project, 'method', text)
    const shown = await harness(project, ['figures', 'preview', '--wait', '1'])
    assert.equal(shown.code, 0)
    assert.equal(shown.result.problem, null, 'an empty scene is not a failed render')
    assert.match(shown.result.note, /^method has nothing drawn yet/)
    assert.match(shown.result.note, /This is not a failed render/)
    assert.match(shown.result.note, /figures preview --figure method again/)
    const printed = spawn(process.execPath, [cli, 'figures', 'preview', '--project', project], {
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    printed.stdout.on('data', (chunk) => (stdout += chunk))
    await new Promise((resolve) => printed.on('close', resolve))
    assert.match(stdout, /^NOTE method has nothing drawn yet/)
    assert.doesNotMatch(stdout, /could not draw the scene/)
  })
})

test('a blank page for a figure that holds elements is a failed render, with a warning', async () => {
  await withProject(async (project) => {
    const scene = newFigureScene({ widthIn: 3.25, heightIn: 2 })
    scene.elements.push(
      figureElement('rectangle', { id: 'a', x: 20, y: 20, width: 80, height: 40 })
    )
    scene.elements.push(
      figureElement('rectangle', { id: 'b', x: 120, y: 20, width: 80, height: 40 })
    )
    const text = JSON.stringify(scene)
    await writeFile(path.join(project, 'paper/figures/method.excalidraw'), text)
    await writePreview(project, 'method', text)
    const shown = await harness(project, ['figures', 'preview', '--wait', '1'])
    assert.equal(shown.code, 0)
    assert.equal(shown.result.note, null)
    assert.match(shown.result.problem, /^The preview PNG is blank \(702 × 432 px;/)
    assert.match(
      shown.result.problem,
      /Aster could not draw the scene, although the file holds 2 drawn elements/
    )
    // The same scene with ink on the page is neither.
    await writePreview(project, 'method', text, { ink: true })
    const drawn = await harness(project, ['figures', 'preview', '--wait', '1'])
    assert.equal(drawn.result.problem, null)
    assert.equal(drawn.result.note, null)
  })
})

test('deleted elements and the page frame do not count as drawn', async () => {
  await withProject(async (project) => {
    const scene = newFigureScene({ widthIn: 3.25, heightIn: 2 })
    scene.elements.push(
      figureElement('rectangle', {
        id: 'gone',
        x: 20,
        y: 20,
        width: 80,
        height: 40,
        isDeleted: true
      })
    )
    const text = JSON.stringify(scene)
    await writeFile(path.join(project, 'paper/figures/method.excalidraw'), text)
    await writePreview(project, 'method', text)
    const shown = await harness(project, ['figures', 'preview', '--wait', '1'])
    assert.equal(shown.result.problem, null)
    assert.match(shown.result.note, /nothing drawn yet/)
  })
})

const stampHostNow = (cache) =>
  writeFile(
    path.join(cache, '.aster-host-renderer.json'),
    JSON.stringify({ renderer: 'aster-host', at: new Date().toISOString() })
  )

test('with only the server rendering, figures preview waits for it and says the PNG is a draft', async () => {
  await withProject(async (project) => {
    const text = JSON.stringify(newFigureScene({ widthIn: 3.25, heightIn: 2 }))
    await writeFile(path.join(project, 'paper/figures/method.excalidraw'), text)
    const cache = path.join(project, '.aster/cache/figures')
    await stampHostNow(cache)
    const sha = createHash('sha256').update(text).digest('hex')
    // The host answers the request it finds, as orcad's figure renderer does.
    const answer = (async () => {
      for (let attempt = 0; attempt < 200; attempt += 1) {
        if ((await readdir(cache)).includes('method.request.json')) {
          const pixels = Buffer.alloc(702 * 432 * 3, 255)
          pixels.fill(0, 3000, 3600)
          await writeFile(path.join(cache, 'method.png'), encodePng(702, 432, pixels))
          await writeFile(
            path.join(cache, 'method.json'),
            JSON.stringify({
              sceneSha256: sha,
              widthPx: 702,
              heightPx: 432,
              renderedAt: 't',
              renderer: 'host',
              pdf: 'raster-draft'
            })
          )
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    })()
    const shown = await harness(project, ['figures', 'preview', '--wait', '20'])
    await answer
    assert.equal(shown.code, 0)
    assert.equal(shown.result.renderer, 'host')
    assert.match(shown.result.draft, /drawn on this server/)
    assert.match(shown.result.draft, /leave figures publish until then/)
  })
})

test('a server that has not finished is a timeout to wait out, not "Aster is not connected"', async () => {
  await withProject(async (project) => {
    const text = JSON.stringify(newFigureScene({ widthIn: 3.25, heightIn: 2 }))
    await writeFile(path.join(project, 'paper/figures/method.excalidraw'), text)
    await stampHostNow(path.join(project, '.aster/cache/figures'))
    const waited = await harness(project, ['figures', 'preview', '--wait', '1'])
    assert.equal(waited.result.error.code, 'preview_timeout')
    assert.match(waited.result.error.message, /Aster's renderer on this server has not finished/)
    assert.doesNotMatch(waited.result.error.message, /not connected/)
  })
})

test("figures publish leaves the server's raster draft out of the paper", async () => {
  await withProject(async (project) => {
    const text = JSON.stringify(newFigureScene({ widthIn: 3.25, heightIn: 2 }))
    await mkdir(path.join(project, '.aster/figures'), { recursive: true })
    await writeFile(path.join(project, '.aster/figures/method.excalidraw'), text)
    await writeFile(path.join(project, '.aster/figures/method.pdf'), '%PDF-1.4 draft')
    const cache = path.join(project, '.aster/cache/figures')
    await stampHostNow(cache)
    const sha = createHash('sha256').update(text).digest('hex')
    await writeFile(
      path.join(cache, 'method.png'),
      encodePng(702, 432, Buffer.alloc(702 * 432 * 3, 255))
    )
    await writeFile(
      path.join(cache, 'method.json'),
      JSON.stringify({
        sceneSha256: sha,
        widthPx: 702,
        heightPx: 432,
        renderedAt: 't',
        renderer: 'host',
        pdf: 'raster-draft'
      })
    )
    const refused = await harness(project, [
      'figures',
      'publish',
      '--figure',
      'method',
      '--wait',
      '1'
    ])
    assert.equal(refused.code, 1)
    assert.equal(refused.result.error.code, 'pdf_draft')
    assert.match(refused.result.error.message, /a picture of the page, not vector/)
    assert.equal(
      await readFile(path.join(project, 'paper/figures/method.pdf')).catch(() => null),
      null,
      'nothing copied into the paper'
    )
  })
})
