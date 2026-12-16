import { useCallback, useEffect, useRef } from 'react'
import { CaptureUpdateAction, newElementWith } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import {
  FIGURE_UNITS_PER_POINT,
  PAGE_FRAME_ID
} from '../../../../research-harness/research-figures-model.mjs'
import { translate } from './research-figure-geometry-edit'
import {
  addNudge,
  isNudgeModifierKey,
  nudgeJoinsRun,
  nudgeRunFold,
  nudgeRunIdleMs,
  nudgeSelectionKey,
  releaseNudge,
  type NudgeRun
} from './research-figure-nudge-run'

const NUDGE: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
}

export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')
  )
}

type SettleEdit = (
  elements: readonly ExcalidrawElement[],
  selected?: ReadonlySet<string>
) => ExcalidrawElement[]

/**
 * Arrow keys move the selection 1 pt (Shift: 8 pt), followers and connectors with it. A held key,
 * or quick taps, are one undo step: each press is applied unrecorded, and when the run ends (a
 * pause, another key, a click, the window losing focus) it is recorded as one change.
 */
export function useFigureNudge(
  apiRef: React.RefObject<ExcalidrawImperativeAPI | null>,
  settleEdit: SettleEdit
) {
  const runRef = useRef<NudgeRun<ExcalidrawElement> | null>(null)
  const timerRef = useRef<number | null>(null)

  const close = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const run = runRef.current
    runRef.current = null
    return run
  }, [])

  /** Records the open run as one undo step. */
  const record = useCallback(() => {
    const run = close()
    const api = apiRef.current
    const fold = run && api ? nudgeRunFold(run, api.getSceneElementsIncludingDeleted(), bump) : null
    if (!api || !fold) {
      return
    }
    // Why two updates: the first puts back what the run moved without recording, so the second
    // records the whole run against it (the way an agent turn is folded).
    api.updateScene({ elements: fold.back, captureUpdate: CaptureUpdateAction.NEVER })
    api.updateScene({ elements: fold.forward, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
  }, [apiRef, close])

  const schedule = useCallback(
    (run: NudgeRun<ExcalidrawElement>) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
      timerRef.current = window.setTimeout(record, nudgeRunIdleMs(run))
    },
    [record]
  )

  // Why the window: a click anywhere (the Inspector, the toolbar's undo) or leaving the window
  // ends an open run first; with no run open these do nothing.
  useEffect(() => {
    window.addEventListener('pointerdown', record, true)
    window.addEventListener('blur', record)
    return () => {
      window.removeEventListener('pointerdown', record, true)
      window.removeEventListener('blur', record)
    }
  }, [record])

  // Why drop on unmount: the canvas and its undo history go with it.
  useEffect(() => () => void close(), [close])
  const dropNudge = useCallback(() => void close(), [close])

  const nudge = useCallback(
    (event: React.KeyboardEvent): boolean => {
      const api = apiRef.current
      const step = NUDGE[event.key]
      if (!api || !step || event.metaKey || event.ctrlKey || event.altKey) {
        if (!isNudgeModifierKey(event.key)) {
          record()
        }
        return false
      }
      const appState = api.getAppState()
      if (
        isTypingTarget(event.target) ||
        appState.editingTextElement ||
        appState.editingLinearElement ||
        appState.croppingElementId
      ) {
        record()
        return false
      }
      const ids = new Set(
        api
          .getSceneElementsIncludingDeleted()
          .filter(
            (element) =>
              appState.selectedElementIds[element.id] &&
              !element.isDeleted &&
              !element.locked &&
              element.id !== PAGE_FRAME_ID
          )
          .map((element) => element.id)
      )
      const frame = api
        .getSceneElementsIncludingDeleted()
        .some((element) => ids.has(element.id) && element.type === 'frame')
      if (!ids.size || frame) {
        record()
        return false
      }
      const press = { selection: nudgeSelectionKey(ids), at: Date.now(), repeat: event.repeat }
      if (!nudgeJoinsRun(runRef.current, press)) {
        record()
      }
      const elements = api.getSceneElementsIncludingDeleted()
      const unit = (event.shiftKey ? 8 : 1) * FIGURE_UNITS_PER_POINT
      // Why translate: a label a person typed into a box is Excalidraw's bound text, which is
      // not in the selection but has to move with its box.
      const next = settleEdit(translate(elements, ids, step[0] * unit, step[1] * unit), ids)
      api.updateScene({ elements: next, captureUpdate: CaptureUpdateAction.NEVER })
      const run = addNudge(runRef.current, press, elements, next)
      runRef.current = run
      schedule(run)
      event.preventDefault()
      event.stopPropagation()
      return true
    },
    [apiRef, settleEdit, record, schedule]
  )

  /** An arrow was let go: a quick next tap still joins the step, a pause records it. */
  const nudgeKeyUp = useCallback(
    (event: React.KeyboardEvent): void => {
      const run = runRef.current
      if (run && NUDGE[event.key]) {
        const released = releaseNudge(run, Date.now())
        runRef.current = released
        schedule(released)
      }
    },
    [schedule]
  )

  return { nudge, nudgeKeyUp, dropNudge }
}

function bump(element: ExcalidrawElement): ExcalidrawElement {
  return newElementWith(element, {}, true)
}
