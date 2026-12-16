import './excalidraw-asset-path'
import { getNonDeletedElements, restore } from '@excalidraw/excalidraw'
import { figureFilePaths } from '../../../../research-harness/research-figures-model.mjs'
import { parseFigureText, sceneSha256 } from './research-figure-document'
import { keepFigurePersonEdits } from './research-figure-person-edits'
import { FIGURE_PREVIEW_PX_PER_UNIT, readFigurePreviewSidecar } from './research-figure-preview'
import { FigureRenderError, previewSidecarSound } from './research-figure-preview-check'
import { figureSceneData } from './research-figure-scene-data'
import {
  writeFigureExports,
  type FigureExportSource,
  type FigureTarget
} from './research-figures-export'
import { projectOwnerKey, readProjectText } from './research-project-files'
import { readProjectLargeText } from './research-project-images'

const openEditors = new Map<string, number>()

function editorKey(target: FigureTarget): string {
  return `${projectOwnerKey(target.owner)}|${target.folder}|${target.slug}`
}

/** The open editor follows its file and exports it itself; the background renderer waits for it. */
export function noteFigureEditorOpen(target: FigureTarget): () => void {
  const key = editorKey(target)
  openEditors.set(key, (openEditors.get(key) ?? 0) + 1)
  return () => {
    const count = (openEditors.get(key) ?? 1) - 1
    if (count > 0) {
      openEditors.set(key, count)
    } else {
      openEditors.delete(key)
    }
  }
}

export function figureEditorOpen(target: FigureTarget): boolean {
  return openEditors.has(editorKey(target))
}

/**
 * The scene as the editor holds it right after opening the file: what Excalidraw's own restore
 * makes of `figureSceneData`, so the export below is the editor's export of the same file.
 */
export function figureExportSource(text: string): FigureExportSource {
  const data = restore(figureSceneData(text), null, null, { repairBindings: true })
  const elements = getNonDeletedElements(data.elements)
  return {
    getSceneElements: () => elements,
    getFiles: () => data.files,
    getAppState: () => data.appState
  }
}

export type BackgroundRenderResult =
  | 'rendered'
  | 'current'
  | 'invalid'
  | 'deferred'
  /** This version already failed in a way another try would repeat; the scene must change first. */
  | 'known-failure'

/** What a render learned before it ended, so a failure can name the scene version it was about. */
export type BackgroundRenderProgress = { sceneSha256?: string }

/**
 * Renders one figure's exports and preview with no page open: puts the person's edits back on
 * what an agent wrote, then exports exactly as the editor does. An open editor gets the first
 * go (`deferred`); after its grace it is rendered anyway, leaving the person's edits to it.
 * `requestId` is the `figures preview` call waiting on this render: an unreadable file is then an
 * error to tell it, not a half-written file to skip. `signal` stops a render that timed out.
 */
export async function renderFigureInBackground(
  target: FigureTarget,
  {
    editorGraceOver = false,
    requestId,
    signal,
    progress
  }: {
    editorGraceOver?: boolean
    requestId?: string
    signal?: AbortSignal
    progress?: BackgroundRenderProgress
  } = {}
): Promise<BackgroundRenderResult> {
  const open = figureEditorOpen(target)
  if (open && !editorGraceOver) {
    return 'deferred'
  }
  let text = await readProjectLargeText(
    target.owner,
    figureFilePaths(target.folder, target.slug).scene
  )
  if (!open) {
    text = (await keepFigurePersonEdits(target, text)).text
  }
  const parsed = parseFigureText(text)
  const hash = await sceneSha256(text)
  if (progress) {
    progress.sceneSha256 = hash
  }
  if (parsed.issues.length) {
    if (requestId) {
      throw new FigureRenderError('invalid', `the file does not open: ${parsed.issues[0]}`, false)
    }
    return 'invalid'
  }
  const sidecar = await readFigurePreviewSidecar(target.owner, target.slug, readProjectText)
  const failure = sidecar?.failure
  // Why not the server's failures: its renderer is not this one, and this one may well draw it.
  if (
    failure?.sceneSha256 === hash &&
    !failure.retryable &&
    failure.renderer !== 'host' &&
    !requestId
  ) {
    return 'known-failure'
  }
  // Why not the hash alone: an older Aster stamped a blank, tiny preview with the right hash, and
  // trusting it would leave the agent looking at nothing for good. A server draft (drawn while
  // Aster was away) is drawn again here, for the exact preview and the vector PDF.
  if (
    sidecar?.sceneSha256 === hash &&
    sidecar.renderer !== 'host' &&
    previewSidecarSound(sidecar, parsed.elements, FIGURE_PREVIEW_PX_PER_UNIT)
  ) {
    return 'current'
  }
  await writeFigureExports(figureExportSource(text), target, text, 'background', { signal })
  return 'rendered'
}
