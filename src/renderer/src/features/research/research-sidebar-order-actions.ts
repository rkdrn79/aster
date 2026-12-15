import { create } from 'zustand'
import { translate } from '@/i18n/i18n'
import {
  hideResearchSpace,
  moveResearchItem,
  moveResearchItemTo,
  moveResearchProject,
  moveResearchProjectTo,
  resetResearchSidebarOrder,
  showResearchSpace,
  type ResearchOrderChange,
  type ResearchOrderMove,
  type ResearchProjectItem,
  type ResearchSidebarOrder
} from './research-sidebar-order'
import { researchProjectItemLabel } from './research-sidebar-tree-labels'
import { updateResearchSidebarOrder } from './research-sidebar-tree-state'
import type { ResearchSpace } from './research-sidebar-tree-types'

/** What a screen reader is told about the last change to the order, in the sidebar's live region. */
export const useResearchOrderAnnouncement = create<{ message: string }>(() => ({ message: '' }))

export function announceResearchOrder(message: string): void {
  const previous = useResearchOrderAnnouncement.getState().message
  // Why the trailing space on a repeat: a live region says nothing when its text is unchanged.
  useResearchOrderAnnouncement.setState({ message: message === previous ? `${message} ` : message })
}

type Mover = (order: ResearchSidebarOrder) => ResearchOrderChange | null

/** Applies a move to what storage holds and says where the row went, or why it stayed. */
function commitMove(name: string, move: ResearchOrderMove | null, mover: Mover): boolean {
  const landed: ResearchOrderChange[] = []
  updateResearchSidebarOrder((order) => {
    const next = mover(order)
    if (next) {
      landed.push(next)
    }
    return next?.order ?? null
  })
  const change = landed.at(0)
  if (change) {
    announceResearchOrder(
      translate('research.order.moved', 'Moved {{name}} to position {{position}} of {{count}}', {
        name,
        position: change.position,
        count: change.count
      })
    )
    return true
  }
  if (move === 'up' || move === 'top') {
    announceResearchOrder(
      translate('research.order.alreadyFirst', '{{name}} is already first', { name })
    )
  } else if (move === 'down') {
    announceResearchOrder(
      translate('research.order.alreadyLast', '{{name}} is already last', { name })
    )
  }
  return false
}

type LiveProject = { key: string }

export function moveResearchProjectRow(
  live: readonly LiveProject[],
  project: { key: string; name: string },
  move: ResearchOrderMove
): boolean {
  return commitMove(project.name, move, (order) =>
    moveResearchProject(order, live, project.key, move)
  )
}

export function dropResearchProjectRow(
  live: readonly LiveProject[],
  project: { key: string; name: string },
  gap: number
): boolean {
  return commitMove(project.name, null, (order) =>
    moveResearchProjectTo(order, live, project.key, gap)
  )
}

export function moveResearchItemRow(item: ResearchProjectItem, move: ResearchOrderMove): boolean {
  return commitMove(researchProjectItemLabel(item), move, (order) =>
    moveResearchItem(order, item, move)
  )
}

export function dropResearchItemRow(item: ResearchProjectItem, gap: number): boolean {
  return commitMove(researchProjectItemLabel(item), null, (order) =>
    moveResearchItemTo(order, item, gap)
  )
}

export function hideResearchSpaceRow(space: ResearchSpace): void {
  updateResearchSidebarOrder((order) => hideResearchSpace(order, space))
  announceResearchOrder(
    translate('research.order.hiddenSpace', '{{name}} hidden in all projects', {
      name: researchProjectItemLabel(space)
    })
  )
}

export function showResearchSpaceRow(space: ResearchSpace): void {
  updateResearchSidebarOrder((order) => showResearchSpace(order, space))
  announceResearchOrder(
    translate('research.order.shownSpace', '{{name}} shown in all projects', {
      name: researchProjectItemLabel(space)
    })
  )
}

export function resetResearchOrder(): void {
  updateResearchSidebarOrder(resetResearchSidebarOrder)
  announceResearchOrder(translate('research.order.resetDone', 'Sidebar order reset'))
}
