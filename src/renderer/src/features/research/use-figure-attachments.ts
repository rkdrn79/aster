import { useCallback, useEffect, useRef } from 'react'
import { CaptureUpdateAction } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { settleFigure, type SettleOptions } from './research-figure-settle'
import {
  baselineSettled,
  commitSettled,
  createSettleMemory,
  rebaselineSettled,
  type SettleMemory
} from './research-figure-settle-state'
import { figureSceneReplacing, onFigureSceneReplaced } from './research-figure-scene-replace'
import { withSettleUpdates } from './research-figure-scene-updates'
import { useFigureNudge } from './use-figure-nudge'

export { isTypingTarget } from './use-figure-nudge'

/**
 * True while a gesture or an edit is under way (a drag, a resize, typing, drawing): what settling
 * changes then belongs to that edit's undo step, which Excalidraw records when it ends.
 */
function editUnderWay(appState: AppState): boolean {
  return Boolean(
    appState.selectedElementsAreBeingDragged ||
    appState.isResizing ||
    appState.isRotating ||
    appState.editingTextElement ||
    appState.newElement ||
    appState.multiElement ||
    appState.selectionElement
  )
}

function optionsOf(appState: AppState): SettleOptions {
  const selected = new Set(
    Object.keys(appState.selectedElementIds).filter((id) => appState.selectedElementIds[id])
  )
  return { resizing: appState.isResizing, selected }
}

/**
 * Keeps an agent's figure whole while a person edits it (see `settleFigure`): runs after every
 * canvas change and once more on pointer up, so a drag and what follows it are one undo step.
 */
export function useFigureAttachments(apiRef: React.RefObject<ExcalidrawImperativeAPI | null>) {
  const memoryRef = useRef<SettleMemory>(createSettleMemory())
  const unsubscribeRef = useRef<(() => void) | null>(null)
  const pointerDownRef = useRef(false)
  useEffect(() => () => unsubscribeRef.current?.(), [])

  const settle = useCallback(
    (elements: readonly ExcalidrawElement[], appState: AppState, recordsNext = false) => {
      const api = apiRef.current
      const memory = memoryRef.current
      // Why: an agent's write (or a restore) is taken as it is; `rebaseline` follows it.
      if (!api || figureSceneReplacing(api)) {
        return
      }
      if (!memory.seen.size) {
        baselineSettled(memory, elements)
        return
      }
      const gesture = pointerDownRef.current || editUnderWay(appState)
      const updates = settleFigure(elements, memory, {
        ...optionsOf(appState),
        gesture: gesture && !recordsNext
      })
      if (!updates.size) {
        commitSettled(memory, elements)
        return
      }
      const next = withSettleUpdates(elements, updates)
      commitSettled(memory, next)
      // Why EVENTUALLY during an edit: it is not recorded yet (a drag records on pointer up), so
      // both land in one undo step. Why NEVER after one (an undo, a key, an Inspector edit):
      // Excalidraw leaves an EVENTUALLY change pending until its own next record, and until then
      // drops these elements from every undo step `updateScene` records (a style, a role).
      const during = recordsNext || gesture
      api.updateScene({
        elements: next,
        captureUpdate: during ? CaptureUpdateAction.EVENTUALLY : CaptureUpdateAction.NEVER
      })
    },
    [apiRef]
  )

  /** The scene was replaced from disk: what is there now is where everything belongs. */
  const rebaseline = useCallback((api: ExcalidrawImperativeAPI) => {
    rebaselineSettled(memoryRef.current, api.getSceneElementsIncludingDeleted())
  }, [])

  /** Settles a scene an edit proposes, before it is applied, so both are one undo step. */
  const settleEdit = useCallback(
    (elements: readonly ExcalidrawElement[], selected: ReadonlySet<string> = new Set()) => {
      const memory = memoryRef.current
      const next = withSettleUpdates(elements, settleFigure(elements, memory, { selected }))
      commitSettled(memory, next)
      return next
    },
    []
  )

  const { nudge, nudgeKeyUp, dropNudge } = useFigureNudge(apiRef, settleEdit)

  const attachSettling = useCallback(
    (api: ExcalidrawImperativeAPI) => {
      unsubscribeRef.current?.()
      const offPointerDown = api.onPointerDown(() => {
        pointerDownRef.current = true
      })
      // Why pointer up: Excalidraw fires it before it records the gesture for undo.
      const offPointerUp = api.onPointerUp(() => {
        pointerDownRef.current = false
        settle(api.getSceneElementsIncludingDeleted(), api.getAppState(), true)
      })
      // Why: an agent turn folded into one undo step, or a restored version, is not re-settled;
      // an open nudge run is dropped, not recorded, as the replacement records its own step.
      const offReplaced = onFigureSceneReplaced(api, () => {
        dropNudge()
        rebaseline(api)
      })
      unsubscribeRef.current = () => {
        offPointerDown()
        offPointerUp()
        offReplaced()
      }
    },
    [settle, rebaseline, dropNudge]
  )

  return { settle, settleEdit, attachSettling, rebaseline, nudge, nudgeKeyUp }
}
