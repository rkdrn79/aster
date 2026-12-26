import { useEffect, useLayoutEffect, useRef } from 'react'
import { ORCA_WORKTREE_FILE_CHANGE_EVENT } from '@/hooks/worktree-file-change-event'
import { dirname } from '@/lib/path'
import type { FsChangedPayload } from '../../../../shared/filesystem-entry-types'
import {
  normalizeRuntimePathForComparison,
  relativePathInsideRoot
} from '../../../../shared/cross-platform-path'

/** Quiet time after the last write before the preview reloads. */
export const HTML_LIVE_RELOAD_DEBOUNCE_MS = 300
/** An agent that writes without pause still sees its report refresh this often. */
export const HTML_LIVE_RELOAD_MAX_WAIT_MS = 1500

/** What a document pulls in beside itself: pages, styles, scripts, data, images and fonts. */
const PREVIEW_ASSET =
  /\.(?:html?|css|m?js|json|csv|tsv|svg|png|jpe?g|gif|webp|avif|bmp|ico|woff2?|ttf|otf)$/i

/**
 * Whether a watch batch can change what the preview shows: the document itself, or an asset in its
 * folder or below (where its relative links resolve). An overflow names nothing, so it counts.
 */
export function htmlPreviewChangeMatters(
  payload: FsChangedPayload,
  document: { worktreePath: string; filePath: string }
): boolean {
  if (
    normalizeRuntimePathForComparison(payload.worktreePath) !==
    normalizeRuntimePathForComparison(document.worktreePath)
  ) {
    return false
  }
  const target = normalizeRuntimePathForComparison(document.filePath)
  const folder = dirname(document.filePath)
  return payload.events.some((event) => {
    if (event.kind === 'overflow') {
      return true
    }
    if (event.isDirectory) {
      return false
    }
    return [event.absolutePath, event.oldAbsolutePath].some(
      (path) =>
        path !== undefined &&
        (normalizeRuntimePathForComparison(path) === target ||
          (relativePathInsideRoot(folder, path) !== null && PREVIEW_ASSET.test(path)))
    )
  })
}

/**
 * Waits for writes to settle before it fires, but never longer than the ceiling: a trailing wait
 * alone never fires while an agent keeps writing.
 */
export function createHtmlLiveReloadScheduler(fire: () => void): {
  schedule: () => void
  cancel: () => void
} {
  let timer: ReturnType<typeof setTimeout> | undefined
  let firstChangeAt = 0
  return {
    schedule: () => {
      const now = Date.now()
      if (timer === undefined) {
        firstChangeAt = now
      } else {
        clearTimeout(timer)
      }
      const left = HTML_LIVE_RELOAD_MAX_WAIT_MS - (now - firstChangeAt)
      timer = setTimeout(
        () => {
          timer = undefined
          fire()
        },
        Math.max(0, Math.min(HTML_LIVE_RELOAD_DEBOUNCE_MS, left))
      )
    },
    cancel: () => {
      clearTimeout(timer)
      timer = undefined
    }
  }
}

/**
 * Reloads a preview when its document or an asset beside it changes on disk: agent-written reports
 * and dashboards update as they are written. It rides the app's own watch (local and paired
 * servers alike) and polls nothing. A hidden preview reloads once it is shown again.
 */
export function useResearchHtmlLiveReload({
  enabled,
  visible,
  worktreePath,
  runtimeEnvironmentId,
  filePath,
  reload
}: {
  enabled: boolean
  visible: boolean
  worktreePath: string | null
  runtimeEnvironmentId: string | null
  filePath: string
  reload: () => void
}): void {
  const reloadRef = useRef(reload)
  const visibleRef = useRef(visible)
  const staleRef = useRef(false)
  useLayoutEffect(() => {
    reloadRef.current = reload
    visibleRef.current = visible
  })

  useEffect(() => {
    if (!enabled || !worktreePath) {
      return
    }
    const owner = runtimeEnvironmentId?.trim() || null
    const scheduler = createHtmlLiveReloadScheduler(() => {
      if (!visibleRef.current) {
        staleRef.current = true
        return
      }
      reloadRef.current()
    })
    const handleChange = (event: WindowEventMap[typeof ORCA_WORKTREE_FILE_CHANGE_EVENT]): void => {
      const { payload, runtimeEnvironmentId: eventOwner } = event.detail
      if (eventOwner === owner && htmlPreviewChangeMatters(payload, { worktreePath, filePath })) {
        scheduler.schedule()
      }
    }
    window.addEventListener(ORCA_WORKTREE_FILE_CHANGE_EVENT, handleChange)
    return () => {
      scheduler.cancel()
      window.removeEventListener(ORCA_WORKTREE_FILE_CHANGE_EVENT, handleChange)
    }
  }, [enabled, filePath, runtimeEnvironmentId, worktreePath])

  useEffect(() => {
    if (visible && staleRef.current) {
      staleRef.current = false
      reloadRef.current()
    }
  }, [visible])
}
