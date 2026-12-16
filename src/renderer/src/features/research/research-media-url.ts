import { useEffect, useState } from 'react'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import type { ResearchMediaKind } from '../../../../shared/research/research-run-media'
import { mediaFileType } from '../../../../shared/media-file-extensions'
import { researchErrorText } from './research-error-text'
import {
  readResearchImageBlobUrl,
  RESEARCH_MEDIA_NEEDS_PAIRED_SERVER,
  researchRemoteMediaAddress
} from './research-file-reader'
import { requestRemoteImageUrl, requestRemoteMediaUrl } from '@/runtime/runtime-media-url'

/** Where a media path is read from: the Run's workspace on its host. */
export type ResearchMediaSource = Pick<
  ResearchRunRecord,
  'workspacePath' | 'workspaceId' | 'hostId'
>

type ResearchMediaUrl = { url: string; kind: ResearchMediaKind; bytes: number }

const MAX_CACHED_URLS = 4000
// Why cache: main hands out a fresh URL per request, and a fresh src would reload the element.
const urls = new Map<string, Promise<ResearchMediaUrl>>()

export const MEDIA_OUTSIDE_PROJECT = 'This file is outside the project.'

async function fetchRemoteMediaUrl(
  source: ResearchMediaSource,
  path: string,
  kind: 'video' | 'audio'
): Promise<ResearchMediaUrl> {
  const address = researchRemoteMediaAddress(source, path)
  const granted = address ? await requestRemoteMediaUrl(address) : null
  if (!granted) {
    throw new Error(RESEARCH_MEDIA_NEEDS_PAIRED_SERVER)
  }
  return { url: granted.url, kind, bytes: granted.size }
}

/** A Run's image on its server: main's cached whole-file read when it can, else the bounded read. */
async function fetchRemoteImageUrl(
  source: ResearchMediaSource,
  path: string
): Promise<ResearchMediaUrl> {
  const address = researchRemoteMediaAddress(source, path)
  const granted = address ? await requestRemoteImageUrl(address).catch(() => null) : null
  if (granted) {
    return { url: granted.url, kind: 'image', bytes: 0 }
  }
  return { url: await readResearchImageBlobUrl(source, path), kind: 'image', bytes: 0 }
}

function fetchMediaUrl(source: ResearchMediaSource, path: string): Promise<ResearchMediaUrl> {
  if (source.hostId !== 'local') {
    const kind = mediaFileType(path)?.kind
    if (kind === 'image') {
      return fetchRemoteImageUrl(source, path)
    }
    return kind === 'video' || kind === 'audio'
      ? fetchRemoteMediaUrl(source, path, kind)
      : Promise.reject(new Error('Only image, video and audio files can be shown.'))
  }
  const api = window.api.researchMedia
  if (!api) {
    return Promise.reject(new Error('Reload this window to show media.'))
  }
  return api.url({ workspacePath: source.workspacePath, path })
}

function requestMediaUrl(source: ResearchMediaSource, path: string): Promise<ResearchMediaUrl> {
  const key = JSON.stringify([source.hostId, source.workspaceId, source.workspacePath, path])
  const cached = urls.get(key)
  if (cached) {
    return cached
  }
  const request = fetchMediaUrl(source, path)
  urls.set(key, request)
  request.catch(() => {
    if (urls.get(key) === request) {
      urls.delete(key)
    }
  })
  if (urls.size > MAX_CACHED_URLS) {
    const oldest = urls.keys().next()
    if (!oldest.done) {
      urls.delete(oldest.value)
    }
  }
  return request
}

// Why NUL: main refuses it in a path, so it cannot occur inside a candidate.
const PATH_SEPARATOR = '\u0000'

/** The first candidate main serves; a missing first candidate falls through to the next. */
async function firstMediaUrl(
  source: ResearchMediaSource,
  paths: readonly string[]
): Promise<ResearchMediaUrl> {
  let firstError: unknown = new Error(MEDIA_OUTSIDE_PROJECT)
  for (const [index, path] of paths.entries()) {
    try {
      return await requestMediaUrl(source, path)
    } catch (cause) {
      if (index === 0) {
        firstError = cause
      }
    }
  }
  throw firstError
}

/**
 * A loadable URL for a media file given as project-relative paths to try in order, requested
 * only once `wanted` turns true. No paths means the file is outside the project.
 */
export function useResearchMediaUrl(
  source: ResearchMediaSource,
  paths: readonly string[],
  wanted: boolean
): { url: string | null; error: string | null } {
  const { hostId, workspaceId, workspacePath } = source
  const pathsKey = paths.join(PATH_SEPARATOR)
  const key = JSON.stringify([hostId, workspaceId, workspacePath, pathsKey])
  const [loaded, setLoaded] = useState<{ key: string; url: string | null; error: string | null }>()
  useEffect(() => {
    if (!wanted || !pathsKey) {
      return
    }
    const requestKey = JSON.stringify([hostId, workspaceId, workspacePath, pathsKey])
    let active = true
    firstMediaUrl({ hostId, workspaceId, workspacePath }, pathsKey.split(PATH_SEPARATOR)).then(
      (result) => {
        if (active) {
          setLoaded({ key: requestKey, url: result.url, error: null })
        }
      },
      (cause: unknown) => {
        if (active) {
          setLoaded({ key: requestKey, url: null, error: researchErrorText(cause) })
        }
      }
    )
    return () => {
      active = false
    }
  }, [hostId, workspaceId, workspacePath, pathsKey, wanted])
  if (!pathsKey) {
    return { url: null, error: MEDIA_OUTSIDE_PROJECT }
  }
  return loaded?.key === key ? loaded : { url: null, error: null }
}

/** A ref for an element and whether it has come within a screen's reach of the viewport. */
export function useNearViewport(): [(element: Element | null) => void, boolean] {
  const [element, setElement] = useState<Element | null>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (!element || near) {
      return
    }
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true)
          observer.disconnect()
        }
      },
      { rootMargin: '240px' }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [element, near])
  return [setElement, near]
}
