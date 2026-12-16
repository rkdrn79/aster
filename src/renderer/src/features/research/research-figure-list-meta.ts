import './excalidraw-asset-path'
import { useEffect, useState } from 'react'
import {
  PAGE_FRAME_ID,
  figureFilePaths
} from '../../../../research-harness/research-figures-model.mjs'
import { sceneSha256 } from './research-figure-document'
import { figureSceneMeta, type FigureSceneMeta } from './research-figure-list-model'
import { registerPaperFonts } from './research-figure-paper-fonts'
import {
  filesWithImagePlaceholders,
  readSceneWithoutFiles,
  SCENE_HEAD_MIN_FILE_BYTES
} from './research-figure-scene-head'
import { limitThumbnailRead, signatureSize } from './research-figure-thumbnail-reads'
import {
  projectFileBlockReader,
  readProjectText,
  type ProjectFileOwner
} from './research-project-files'
import { readProjectLargeText } from './research-project-images'

export type FigureListMeta = FigureSceneMeta & { thumbnail: string | null }

const cache = new Map<string, Promise<FigureListMeta>>()
const settled = new Map<string, FigureListMeta>()
const hashes = new Map<string, Promise<string | null>>()
const settledHashes = new Map<string, string | null>()
// Why: frames are editing aids; thumbnails show their contents, never their outline or name.
const FRAME_RENDERING = { enabled: true, clip: true, name: false, outline: false }

type SceneElement = {
  id: string
  type: string
  isDeleted?: boolean
  frameId?: string | null
  fileId?: string | null
}

/** The scene for the list: without its embedded images when it is large, else read whole. */
async function readListScene(
  owner: ProjectFileOwner,
  path: string,
  signature: string
): Promise<string> {
  const size = signatureSize(signature)
  if (size !== null && size >= SCENE_HEAD_MIN_FILE_BYTES) {
    try {
      const light = await readSceneWithoutFiles(projectFileBlockReader(owner, path).read, size)
      if (light !== null) {
        return light
      }
    } catch {
      // Why not fatal: an older host or a changed file still has the whole read below.
    }
  }
  return readProjectText(owner, path)
}

/** The figure drawn small from its scene, so it shows before it was ever opened or exported. */
async function sceneThumbnail(sceneText: string): Promise<string | null> {
  const { FONT_FAMILY, exportToSvg } = await import('@excalidraw/excalidraw')
  registerPaperFonts(FONT_FAMILY)
  // Why JSON.parse's any: Excalidraw restores whatever the file holds, as the editor does.
  const scene = JSON.parse(sceneText)
  const all: SceneElement[] = Array.isArray(scene?.elements) ? scene.elements : []
  const live = all.filter((element) => !element.isDeleted)
  const page = live.find((element) => element.id === PAGE_FRAME_ID && element.type === 'frame')
  // Why: Excalidraw exports only the exporting frame's own children, so areas count as the page's.
  const elements = page
    ? live
        .filter((element) => element.type !== 'frame' || element.id === page.id)
        .map((element) =>
          element.frameId && element.frameId !== page.id
            ? { ...element, frameId: page.id }
            : element
        )
    : live
  if (elements.length <= (page ? 1 : 0)) {
    return null
  }
  const svg = await exportToSvg({
    elements: JSON.parse(JSON.stringify(elements)),
    files: filesWithImagePlaceholders(elements, scene?.files),
    appState: {
      exportBackground: true,
      exportWithDarkMode: false,
      viewBackgroundColor: '#ffffff',
      frameRendering: FRAME_RENDERING
    },
    exportPadding: page ? 0 : 8,
    exportingFrame: page ? JSON.parse(JSON.stringify(page)) : null,
    skipInliningFonts: true
  })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.outerHTML)}`
}

function loadMeta(
  owner: ProjectFileOwner,
  folder: string,
  slug: string,
  signature: string,
  key: string
): Promise<FigureListMeta> {
  const known = cache.get(key)
  if (known) {
    return known
  }
  const loading = limitThumbnailRead(async () => {
    const text = await readListScene(owner, figureFilePaths(folder, slug).scene, signature)
    return { ...figureSceneMeta(text), thumbnail: await sceneThumbnail(text).catch(() => null) }
  }).catch(() => ({ title: null, caption: null, thumbnail: null }))
  cache.set(key, loading)
  void loading.then((meta) => settled.set(key, meta))
  return loading
}

function loadSceneHash(
  owner: ProjectFileOwner,
  folder: string,
  slug: string,
  key: string
): Promise<string | null> {
  const known = hashes.get(key)
  if (known) {
    return known
  }
  const loading = limitThumbnailRead(() =>
    readProjectLargeText(owner, figureFilePaths(folder, slug).scene)
  ).then(sceneSha256, () => null)
  hashes.set(key, loading)
  void loading.then((hash) => settledHashes.set(key, hash))
  return loading
}

function metaKey(owner: ProjectFileOwner, folder: string | null, slug: string, signature: string) {
  return folder ? `${owner.workspaceId}|${folder}/${slug}|${signature}` : ''
}

/**
 * A figure's title, proposed caption and thumbnail, read again whenever its scene changes; read
 * only once `wanted` (its entry is near the viewport, or a search may need its title).
 */
export function useFigureListMeta(
  owner: ProjectFileOwner,
  folder: string | null,
  slug: string,
  signature: string,
  wanted: boolean
): FigureListMeta | null {
  const key = metaKey(owner, folder, slug, signature)
  const [loaded, setLoaded] = useState<{ key: string; meta: FigureListMeta } | null>(null)
  useEffect(() => {
    if (!folder || !wanted || settled.has(key)) {
      return
    }
    let live = true
    void loadMeta(owner, folder, slug, signature, key).then((meta) => {
      if (live) {
        setLoaded({ key, meta })
      }
    })
    return () => {
      live = false
    }
  }, [owner, folder, slug, signature, key, wanted])
  return settled.get(key) ?? (loaded?.key === key ? loaded.meta : null)
}

/**
 * The scene's hash, which a paper copy made from it is compared with; null until read. It takes
 * the whole scene, images and all, so the list asks only for a figure with a paper copy.
 */
export function useFigureSceneHash(
  owner: ProjectFileOwner,
  folder: string | null,
  slug: string,
  signature: string,
  wanted: boolean
): string | null {
  const key = metaKey(owner, folder, slug, signature)
  const [loaded, setLoaded] = useState<{ key: string; hash: string | null } | null>(null)
  useEffect(() => {
    if (!folder || !wanted || settledHashes.has(key)) {
      return
    }
    let live = true
    void loadSceneHash(owner, folder, slug, key).then((hash) => {
      if (live) {
        setLoaded({ key, hash })
      }
    })
    return () => {
      live = false
    }
  }, [owner, folder, slug, key, wanted])
  return settledHashes.get(key) ?? (loaded?.key === key ? loaded.hash : null)
}

/** The manuscript's text, read again when its signature changes; null until read or missing. */
export function useManuscriptText(
  owner: ProjectFileOwner,
  manuscript: string | null,
  signature: string
): string | null {
  const key = manuscript && signature ? `${manuscript}|${signature}` : ''
  const [loaded, setLoaded] = useState<{ key: string; text: string | null } | null>(null)
  useEffect(() => {
    if (!manuscript || !key) {
      return
    }
    let live = true
    void readProjectText(owner, manuscript).then(
      (text) => live && setLoaded({ key, text }),
      () => live && setLoaded({ key, text: null })
    )
    return () => {
      live = false
    }
  }, [owner, manuscript, key])
  // Why the last text while the next loads: badges should not blink on every manuscript save.
  return key ? (loaded?.text ?? null) : null
}
