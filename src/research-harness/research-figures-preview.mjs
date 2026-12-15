// `figures preview`: waits for Aster's PNG of the current scene. Aster on the person's computer
// renders it in the background whenever it runs and is connected to the project (the Figures page
// need not be open), stamps `cache/figures/.aster-renderer.json` while it does, and answers the
// request file this writes first. The project's host (orcad) renders what Aster leaves, stamping
// `.aster-host-renderer.json`, and its previews say they are drafts (`renderer: 'host'`). Without
// either stamp the wait is short and says so plainly.
// When Aster cannot draw a scene it says why in the sidecar (`failure`), and this reports it at once
// instead of waiting out the clock.
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { HarnessError } from './research-harness-error.mjs'
import { projectLayout } from './research-layout.mjs'
import { imageSize } from './research-figures-image.mjs'
import { pngIsBlank } from './research-figures-png.mjs'
import { sha256 } from './research-figures-folders.mjs'
import {
  checkFigureScene,
  figureHostRendererPath,
  figurePage,
  figurePreviewPaths,
  figureRendererPath
} from './research-figures-model.mjs'
import { personEditStatus } from './research-figures-person-files.mjs'

/** How long `figures preview` waits by default: Aster renders in seconds, a minute when busy. */
export const PREVIEW_WAIT_SECONDS = 90
/** Aster stamps every 30 s; an older stamp means it is not rendering this project now. */
export const RENDERER_FRESH_MS = 75_000
// Why still wait without a stamp: Aster may be connecting, or older and rendering open figures.
export const UNCONNECTED_WAIT_SECONDS = 20

async function readJson(target) {
  try {
    return JSON.parse(await readFile(target, 'utf8'))
  } catch {
    return null
  }
}

async function stampState(file, now) {
  const stamp = await readJson(file)
  const at = Date.parse(stamp?.at ?? '')
  return {
    seenAt: Number.isFinite(at) ? at : null,
    fresh: Number.isFinite(at) && now - at < RENDERER_FRESH_MS
  }
}

/**
 * Whether Aster on the person's computer renders this project's previews now (`fresh`, from its
 * stamp), and whether the project's host does (`host`): orcad draws them while Aster is away.
 */
export async function figureRendererState(project, now = Date.now()) {
  const root = projectLayout(project).root
  return {
    ...(await stampState(path.join(project, figureRendererPath(root)), now)),
    host: await stampState(path.join(project, figureHostRendererPath(root)), now)
  }
}

function agoText(ms) {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 2) {
    return 'a minute ago'
  }
  if (minutes < 120) {
    return `${minutes} minutes ago`
  }
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours} hours ago` : `${Math.round(hours / 24)} days ago`
}

/**
 * The miss when neither Aster on the person's computer nor the project's host renders previews
 * now (a host from before its renderer, or one that cannot run it): the figure file is saved, and
 * Aster draws the request first once it is back, so the agent keeps working from the text tools.
 */
export function notConnectedMessage(slug, renderer, now = Date.now(), sidecar = null) {
  const last = renderer.seenAt ? ` (it last rendered here ${agoText(now - renderer.seenAt)})` : ''
  const older = sidecar?.renderedAt
    ? ` An older preview of ${slug} exists (rendered ${sidecar.renderedAt}) but it shows an earlier version of the file, so do not judge the figure from it.`
    : ''
  return `No preview of ${slug}: Aster on the person's computer renders previews, and it is not connected to this project right now${last}. The figure file is saved, and the request for this version is waiting, so Aster draws it first once it is running and connected.${older} Keep working from figures check (geometry, overlaps, text fit), figures show (every element and where it sits) and figures critique (sizes, gaps, colours), and say in your reply that the preview appears once Aster is running on their computer and connected to this project; the figure does not have to be open, so do not ask them to open it.`
}

/**
 * Aster's own account of a render it could not finish for this version of the scene, or null.
 * A failure that a retry could cure (a busy host, a dropped link) counts only when it answers
 * this call's request, so an old one never stands in for a retry; one that would happen again
 * (a blank drawing, a file too large) counts at once.
 */
export function renderFailure(sidecar, sceneSha256, requestId) {
  const failure = sidecar?.failure
  if (!failure || typeof failure !== 'object' || failure.sceneSha256 !== sceneSha256) {
    return null
  }
  return failure.retryable === true && failure.requestId !== requestId ? null : failure
}

function failureText(slug, failure) {
  const why = String(failure.message ?? 'it did not say why').replace(/[.\s]+$/, '')
  const who = failure.renderer === 'host' ? "Aster's renderer on this server" : 'Aster'
  if (failure.retryable === true) {
    return `${who} could not draw ${slug}: ${why}. This may pass: run figures preview --figure ${slug} once more. If it fails again, keep working from figures check and figures show, and say in your reply that the preview could not be drawn.`
  }
  return `${who} could not draw ${slug}: ${why}. Do not judge the figure from any older preview. Run figures check and figures show, fix the scene (any change to the file renders it again), then run figures preview again.`
}

/**
 * Why no Reload or "open it" advice: with Aster connected, a missed preview means it is still
 * busy rendering, so the agent waits longer before telling the person anything.
 */
function previewTimeout(slug, sidecar, waitSeconds, who = 'Aster') {
  const longer = Math.max(180, Math.round(waitSeconds * 2))
  const again = `run figures preview --figure ${slug} --wait ${longer}`
  const shown = sidecar
    ? `The preview of ${slug} from ${sidecar.renderedAt} shows an older version of the file`
    : `There is no preview of ${slug} yet`
  return `${shown}, and ${who} has not finished rendering the current one after ${waitSeconds} s. It is most likely still rendering (it takes longer while it is busy): ${again}. If that times out too, keep working from figures check and say in your reply that the preview did not arrive.`
}

/**
 * Said with a preview the project's host drew while Aster on the person's computer was away: the
 * PNGs are this version, the PDF beside the scene is a picture of it (not vector) until Aster
 * draws it again on its return, so the agent judges from the PNG as usual and does not publish.
 */
export function hostDraftNote(slug) {
  return `This preview was drawn on this server, because Aster on the person's computer is not rendering this project right now. Judge ${slug} from it as usual: it shows the current file. Its PDF is a draft (a picture of the page, not vector) until Aster draws it again when it is back, so leave figures publish until then.`
}

// Why 216: the renderer draws the PDF at 216 dpi (FIGURE_PREVIEW_DPI), 1.5 px per scene unit.
const PREVIEW_PX_PER_UNIT = 216 / 144

/** Elements that print something: not deleted, and not the page frame or an area's outline. */
function drawableElementCount(scene) {
  return Array.isArray(scene?.elements)
    ? scene.elements.filter(
        (element) =>
          element && typeof element === 'object' && !element.isDeleted && element.type !== 'frame'
      ).length
    : 0
}

/** A figure with nothing drawn yet previews as a white page: true, and no failed render. */
function emptySceneNote(slug) {
  return `${slug} has nothing drawn yet (the file holds only its empty page), so its preview is a plain white page. This is not a failed render. Draw into it with its script (figures run --figure ${slug}), then run figures preview --figure ${slug} again.`
}

/**
 * What is wrong with a preview that arrived, as { problem, note }. A problem is a render that
 * failed: a blank page although the file holds drawn elements, or a PNG far smaller than the page
 * (an export that dropped the drawing, such as a scene with NaN coordinates). A note is a blank
 * page that is the truth, because the figure holds nothing yet.
 */
async function previewIssue(png, scene, slug) {
  const none = { problem: null, note: null }
  const bytes = await readFile(png).catch(() => null)
  if (!bytes) {
    return none
  }
  const page = figurePage(scene?.elements ?? [])
  const drawn = drawableElementCount(scene)
  const size = imageSize(bytes)
  const expected = page
    ? {
        width: Math.round(page.width * PREVIEW_PX_PER_UNIT),
        height: Math.round(page.height * PREVIEW_PX_PER_UNIT)
      }
    : null
  const small =
    size && expected && size.width * size.height < expected.width * expected.height * 0.25
  const blank = pngIsBlank(bytes)
  const lostDrawing = blank === true && drawn > 0
  if (!small && !lostDrawing) {
    return blank === true ? { problem: null, note: emptySceneNote(slug) } : none
  }
  const details = [
    size ? `${size.width} × ${size.height} px` : null,
    expected ? `the page is about ${expected.width} × ${expected.height}` : null
  ].filter(Boolean)
  const holds = lostDrawing
    ? `, although the file holds ${drawn} drawn element${drawn === 1 ? '' : 's'}`
    : ''
  return {
    problem: `The preview PNG is ${lostDrawing ? 'blank' : 'far smaller than the page'} (${details.join('; ')}): Aster could not draw the scene${holds}, so do not judge the figure from it. Run figures check and figures show (look for an element with NaN or a huge size), fix the script, run it, and preview again.`,
    note: null
  }
}

/** Asks Aster for this version first, so it renders it before older ones it has queued. */
async function requestRender(project, files, sceneSha256, requestId) {
  const directory = path.join(project, files.directory)
  try {
    await mkdir(directory, { recursive: true })
    await writeFile(path.join(directory, '.gitignore'), '*\n', { flag: 'wx' }).catch(() => {})
    await writeFile(
      path.join(project, files.request),
      `${JSON.stringify({ sceneSha256, id: requestId, at: new Date().toISOString() })}\n`
    )
  } catch {
    // Why quiet: the request only orders Aster's queue; the scene change is seen without it.
  }
}

/** Waits until Aster has rendered the current scene, then returns the PNG preview's path. */
export async function previewFigure(
  project,
  figure,
  { waitSeconds = PREVIEW_WAIT_SECONDS, pollMs = 500 } = {}
) {
  const files = figurePreviewPaths(projectLayout(project).root, figure.slug)
  const started = Date.now()
  const deadline = started + waitSeconds * 1000
  let renderer = await figureRendererState(project)
  let checkedAt = started
  let requested = null
  let sidecar = null
  // Why an id: Aster echoes it in a failure, so a failure of this very request is told from an old one.
  const requestId = randomBytes(4).toString('hex')
  for (;;) {
    const text = await readFile(path.join(project, figure.scene))
    const hash = sha256(text)
    sidecar = await readJson(path.join(project, files.sidecar))
    let scene = null
    try {
      scene = JSON.parse(text.toString('utf8'))
    } catch {
      scene = null
    }
    const failure = renderFailure(sidecar, hash, requestId)
    if (failure) {
      throw new HarnessError('preview_failed', failureText(figure.slug, failure))
    }
    if (sidecar?.sceneSha256 === hash && sidecar.failure?.sceneSha256 !== hash) {
      const inProject = (relative) =>
        typeof relative === 'string' ? path.join(project, relative) : null
      const png = path.join(project, files.png)
      const edits = await personEditStatus(project, figure, scene)
      const { problem, note } = await previewIssue(png, scene, figure.slug)
      return {
        ...(sidecar.renderer === 'host' ? { draft: hostDraftNote(figure.slug) } : {}),
        figure: figure.slug,
        png,
        ...sidecar,
        sceneSha256: hash,
        compare: inProject(sidecar.compare),
        overlay: inProject(sidecar.overlay),
        print: inProject(sidecar.print),
        lint: inProject(sidecar.lint),
        problem,
        note,
        personEdits: edits?.lines ?? []
      }
    }
    if (requested !== hash) {
      requested = hash
      await requestRender(project, files, hash, requestId)
    }
    if (Date.now() - checkedAt >= 5000) {
      checkedAt = Date.now()
      renderer = await figureRendererState(project)
    }
    // Why the host counts: it answers a request the desktop leaves, so the wait is not in vain.
    const someone = renderer.fresh || renderer.host.fresh
    const limit = someone ? deadline : Math.min(deadline, started + UNCONNECTED_WAIT_SECONDS * 1000)
    if (Date.now() >= limit) {
      const issues = scene ? checkFigureScene(scene) : ['not valid JSON']
      if (issues.length) {
        throw new HarnessError(
          'preview_timeout',
          `${figure.scene} does not open, so Aster cannot render it: ${issues[0]}. Run figures check.`
        )
      }
      throw someone
        ? new HarnessError(
            'preview_timeout',
            previewTimeout(
              figure.slug,
              sidecar,
              waitSeconds,
              renderer.fresh ? 'Aster' : "Aster's renderer on this server"
            )
          )
        : new HarnessError(
            'preview_unavailable',
            notConnectedMessage(figure.slug, renderer, Date.now(), sidecar)
          )
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs))
  }
}
