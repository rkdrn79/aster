import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ResearchHomeProject } from './research-home-projects'
import { isDefaultResearchOrder, type ResearchOrderMove } from './research-sidebar-order'
import {
  dropResearchItemRow,
  dropResearchProjectRow,
  hideResearchSpaceRow,
  moveResearchItemRow,
  moveResearchProjectRow,
  resetResearchOrder
} from './research-sidebar-order-actions'
import {
  researchOrderDragStarted,
  researchOrderGapAt,
  researchOrderGapIsStay,
  researchOrderLineY,
  type ResearchOrderBox
} from './research-sidebar-order-drag'
import {
  researchOrderPlace,
  researchTreeOrderGroups,
  type ResearchOrderPlace
} from './research-sidebar-order-groups'
import { focusTreeRow } from './research-sidebar-tree-focus'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'
import type { ResearchTreeRow } from './research-sidebar-tree-types'
import type { ResearchTreeOrderApi } from './ResearchSidebarTreeOrder'

const NO_IDS: ReadonlySet<string> = new Set()
/** How close to the sidebar's top or bottom edge a drag starts to scroll it, and by how much. */
const EDGE_SCROLL_ZONE_PX = 28
const EDGE_SCROLL_STEP_PX = 12

type DropLine = { top: number; left: number; width: number }
type DragState = { rowId: string; rowIds: ReadonlySet<string>; line: DropLine | null }

function rowElement(root: HTMLElement, id: string): HTMLElement | null {
  for (const element of root.querySelectorAll<HTMLElement>('[data-tree-id]')) {
    if (element.dataset.treeId === id) {
      return element
    }
  }
  return null
}

type Measured = { boxes: ResearchOrderBox[]; left: number; width: number } | null

/** Where each row of a group is on screen, in client pixels, for the pointer to be read against. */
function measureGroup(root: HTMLElement, place: ResearchOrderPlace): Measured {
  const boxes: ResearchOrderBox[] = []
  let left = 0
  let width = 0
  for (const unit of place.group.units) {
    const head = rowElement(root, unit.rowId)
    const last = rowElement(root, unit.rowIds.at(-1) ?? unit.rowId)
    if (!head || !last) {
      return null
    }
    const headRect = head.getBoundingClientRect()
    // Why the group box for a project: its inset surface is what the line should sit against.
    const surface =
      unit.subject.kind === 'project' ? (head.closest('[data-tree-project-group]') ?? head) : head
    const surfaceRect = surface.getBoundingClientRect()
    boxes.push({
      top: surfaceRect.top,
      bottom:
        unit.subject.kind === 'project' ? surfaceRect.bottom : last.getBoundingClientRect().bottom,
      mid: headRect.top + headRect.height / 2
    })
    left = surfaceRect.left
    width = surfaceRect.width
  }
  return { boxes, left, width }
}

function scrollParent(root: HTMLElement): HTMLElement | null {
  for (let node = root.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY
    if (overflow === 'auto' || overflow === 'scroll') {
      return node
    }
  }
  return null
}

/**
 * The tree's ordering: which rows can move and where they stand, the moves themselves (menu,
 * Alt+Up and Alt+Down, drag), and the drag's drop line. Every move goes through the same actions,
 * which save the order and tell the live region.
 */
export function useResearchTreeOrder({
  rootRef,
  rows,
  projects
}: {
  rootRef: React.RefObject<HTMLElement | null>
  rows: readonly ResearchTreeRow[]
  /** Every project, in the order shown: what a project move is worked out against. */
  projects: readonly ResearchHomeProject[]
}): {
  api: ResearchTreeOrderApi
  line: DropLine | null
  /** Alt+Up or Alt+Down on a focused row. True when the key was the tree's and is handled. */
  onMoveKey: (rowId: string | null, key: string) => boolean
} {
  const order = useResearchSidebarTreeState((state) => state.order)
  const groups = useMemo(() => researchTreeOrderGroups(rows), [rows])
  const groupsRef = useRef(groups)
  const projectsRef = useRef(projects)
  const [drag, setDrag] = useState<DragState | null>(null)
  const cleanup = useRef<(() => void) | null>(null)
  const refocus = useRef<string | null>(null)

  useEffect(() => {
    groupsRef.current = groups
    projectsRef.current = projects
  })

  useLayoutEffect(() => {
    if (refocus.current) {
      focusTreeRow(rootRef.current, refocus.current)
      refocus.current = null
    }
  }, [rows, rootRef])
  useEffect(() => () => cleanup.current?.(), [])

  const place = useCallback((rowId: string) => researchOrderPlace(groups, rowId), [groups])

  const move = useCallback((row: ResearchTreeRow, direction: ResearchOrderMove): boolean => {
    const found = researchOrderPlace(groupsRef.current, row.id)
    if (!found) {
      return false
    }
    const { subject } = found.unit
    return subject.kind === 'project'
      ? moveResearchProjectRow(projectsRef.current, subject, direction)
      : moveResearchItemRow(subject.item, direction)
  }, [])

  const hide = useCallback((row: ResearchTreeRow) => {
    const found = researchOrderPlace(groupsRef.current, row.id)
    const subject = found?.unit.subject
    if (subject?.kind === 'item' && row.kind === 'space') {
      hideResearchSpaceRow(row.space)
    }
  }, [])

  const gripDown = useCallback(
    (event: React.PointerEvent<HTMLElement>, row: ResearchTreeRow) => {
      const root = rootRef.current
      const found = researchOrderPlace(groupsRef.current, row.id)
      if (!root || !found || event.button !== 0 || cleanup.current) {
        return
      }
      // Why: no text selection, and the row does not take focus from where the person was.
      event.preventDefault()
      event.stopPropagation()
      const origin = { x: event.clientX, y: event.clientY }
      // Why: a row that opens its page in a window when dragged out must not start that drag.
      const nativeDrag = event.currentTarget.closest<HTMLElement>('[draggable="true"]')
      nativeDrag?.setAttribute('draggable', 'false')
      const scroller = scrollParent(root)
      // Why one set for the whole drag: the rows read it from context, and a new one on every
      // pointer move would redraw the whole tree each time.
      const rowIds: ReadonlySet<string> = new Set(found.unit.rowIds)
      let dragging = false
      let gap: number | null = null

      const stop = (): void => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        window.removeEventListener('keydown', onKey, true)
        window.removeEventListener('blur', onCancel)
        nativeDrag?.setAttribute('draggable', 'true')
        document.body.style.removeProperty('cursor')
        cleanup.current = null
        setDrag(null)
      }
      const onMove = (moveEvent: PointerEvent): void => {
        if (!dragging) {
          if (
            !researchOrderDragStarted(moveEvent.clientX - origin.x, moveEvent.clientY - origin.y)
          ) {
            return
          }
          dragging = true
          document.body.style.cursor = 'grabbing'
        }
        if (scroller) {
          const bounds = scroller.getBoundingClientRect()
          if (moveEvent.clientY < bounds.top + EDGE_SCROLL_ZONE_PX) {
            scroller.scrollTop -= EDGE_SCROLL_STEP_PX
          } else if (moveEvent.clientY > bounds.bottom - EDGE_SCROLL_ZONE_PX) {
            scroller.scrollTop += EDGE_SCROLL_STEP_PX
          }
        }
        const measured = measureGroup(root, found)
        if (!measured) {
          return
        }
        const previousGap = gap
        gap = researchOrderGapAt(measured.boxes, moveEvent.clientY)
        // Why only on a new gap: the line does not move within one, and a redraw per pixel adds up.
        if (gap === previousGap) {
          return
        }
        const lineY = researchOrderLineY(measured.boxes, gap)
        const rootBounds = root.getBoundingClientRect()
        // Why 2 at the very end: the line sits inside the last row's edge, not past it, where the
        // sidebar's own edge would cut it off.
        const lineInset = gap === found.group.units.length ? 2 : 1
        setDrag({
          rowId: found.unit.rowId,
          rowIds,
          line:
            lineY === null || researchOrderGapIsStay(found.index, gap)
              ? null
              : {
                  top: lineY - rootBounds.top - lineInset,
                  left: measured.left - rootBounds.left,
                  width: measured.width
                }
        })
      }
      const onUp = (): void => {
        const landedOn = gap
        const wasDragging = dragging
        stop()
        if (!wasDragging) {
          return
        }
        // Why: the release is followed by a click on the grip; it must not open the row.
        const swallow = (clickEvent: Event): void => clickEvent.stopPropagation()
        window.addEventListener('click', swallow, { capture: true, once: true })
        window.setTimeout(() => window.removeEventListener('click', swallow, true), 100)
        if (landedOn === null) {
          return
        }
        const { subject } = found.unit
        if (subject.kind === 'project') {
          dropResearchProjectRow(projectsRef.current, subject, landedOn)
        } else {
          dropResearchItemRow(subject.item, landedOn)
        }
      }
      const onCancel = (): void => stop()
      const onKey = (keyEvent: KeyboardEvent): void => {
        if (keyEvent.key === 'Escape') {
          keyEvent.preventDefault()
          keyEvent.stopPropagation()
          stop()
        }
      }
      cleanup.current = stop
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
      window.addEventListener('keydown', onKey, true)
      window.addEventListener('blur', onCancel)
    },
    [rootRef]
  )

  const onMoveKey = useCallback(
    (rowId: string | null, key: string): boolean => {
      const row = rowId ? rows.find((entry) => entry.id === rowId) : undefined
      if (!row || !researchOrderPlace(groupsRef.current, row.id)) {
        return false
      }
      // Why: a moved row is re-inserted, which drops the keyboard's place; it is put back after.
      if (move(row, key === 'ArrowUp' ? 'up' : 'down')) {
        refocus.current = row.id
      }
      return true
    },
    [move, rows]
  )

  const api = useMemo<ResearchTreeOrderApi>(
    () => ({
      place,
      move,
      hide,
      reset: resetResearchOrder,
      isDefault: isDefaultResearchOrder(order),
      gripDown,
      draggingId: drag?.rowId ?? null,
      draggingIds: drag?.rowIds ?? NO_IDS
    }),
    [drag?.rowId, drag?.rowIds, gripDown, hide, move, order, place]
  )
  return { api, line: drag?.line ?? null, onMoveKey }
}
