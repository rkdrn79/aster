import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'
import { translate } from '@/i18n/i18n'
import { isWebClientLocation } from '@/lib/web-client-location'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import { TreeRowView, type RowHandlers } from './ResearchSidebarTreeItems'
import { focusTreeRow, focusTreeRowInput } from './research-sidebar-tree-focus'
import { emptyResearchHomeActivity } from './research-home-activity'
import { selectResearchInsideProject } from './research-navigation'
import {
  followResearchPanelDockFromOtherWindows,
  useResearchPanelDockLayout
} from './research-panel-dock-store'
import {
  openResearchConversation,
  reopenResearchConversation,
  openResearchExperiment,
  openResearchExperimentChat,
  openResearchTerminalAgent,
  openResearchTerminalTask,
  openResearchExperiments,
  openResearchProjectHub,
  openResearchSpace,
  openResearchTreeHome,
  researchProjectWorkspace
} from './research-sidebar-open'
import { researchTreeKeyAction, researchTreeTabStop } from './research-sidebar-tree-keys'
import { researchTreeRowPlace } from './research-sidebar-tree-current'
import { ResearchTreeGuideContext, TREE_GUIDE_LEFT_PX } from './ResearchSidebarTreeRow'
import {
  ResearchOrderDropLine,
  ResearchOrderLiveRegion,
  ResearchTreeOrderContext
} from './ResearchSidebarTreeOrder'
import { useResearchTreeOrder } from './use-research-tree-order'
import {
  followResearchSidebarTreeFromOtherWindows,
  setResearchSidebarTreeOpen
} from './research-sidebar-tree-state'
import type { ResearchTreeRow } from './research-sidebar-tree'
import { researchTreeSections } from './research-sidebar-tree-sections'
import { useResearchExperimentSync } from './use-research-experiment-sync'
import { useResearchHomeActivity } from './use-research-home-activity'
import { useResearchSidebarTreeRows } from './use-research-sidebar-tree'
import { researchWindowSideId } from './research-window-surface'

/**
 * Every project with what is in it, as one ARIA tree. A project opens to its chats, Experiments
 * and spaces; a space or chat opens in that project's hub. Up and Down walk the rows, Left and
 * Right fold, Enter opens, Alt+Up and Alt+Down move a project or a row among its neighbours.
 */
export function ResearchSidebarTree({ pinned }: { pinned: boolean }): React.JSX.Element {
  useTranslation()
  const withHome = !pinned && researchWindowSideId() === null
  const { rows, projects, activeProject, activeWorkspaceId, hubSessionId } =
    useResearchSidebarTreeRows({ withHome, pinned })
  const activity = useResearchHomeActivity(projects)
  const { activeView, insideProject } = useAppStore(
    useShallow((state) => ({
      activeView: state.activeView,
      insideProject: selectResearchInsideProject(state)
    }))
  )
  const layout = useResearchPanelDockLayout(activeProject?.key ?? null)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [pickerFor, setPickerFor] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const tabStopId = researchTreeTabStop(rows, focusedId, activeProject?.key ?? null)
  const order = useResearchTreeOrder({ rootRef, rows, projects })

  const syncIssue = useResearchExperimentSync()
  useEffect(() => {
    followResearchSidebarTreeFromOtherWindows()
    followResearchPanelDockFromOtherWindows()
  }, [])

  function toggle(row: ResearchTreeRow): void {
    setResearchSidebarTreeOpen(row.id, row.kind === 'more' ? !row.showingAll : !row.expanded)
  }

  function activate(row: ResearchTreeRow): void {
    // Why nothing for a note: "No agents running" is not a place.
    if (row.kind === 'terminal-empty') {
      return
    }
    switch (row.kind) {
      case 'home':
      case 'planning':
      case 'compute':
        openResearchTreeHome(row.kind)
        return
      case 'project':
        setResearchSidebarTreeOpen(row.id, true)
        openResearchProjectHub(researchProjectWorkspace(row.project, activeWorkspaceId))
        return
      case 'chats':
      case 'chats-closed':
      case 'more':
        toggle(row)
        return
      case 'conversation':
        openResearchConversation(row.project, row.conversation.tab)
        return
      case 'closed-chat':
        reopenResearchConversation(row.project, row.chat.sessionId)
        return
      case 'experiments':
        // Why: a browser has no Runs panel; the row only opens its list.
        if (isWebClientLocation()) {
          toggle(row)
        } else {
          openResearchExperiments(row.project)
        }
        return
      case 'experiment':
        openResearchExperiment(row.project, row.experiment)
        return
      case 'experiment-chat':
        openResearchExperimentChat(row.project, row.experiment, row.conversation.tab)
        return
      case 'experiment-filter':
        focusTreeRowInput(rootRef.current, row.id)
        return
      case 'terminal-worktree':
        toggle(row)
        return
      case 'terminal-agent':
        openResearchTerminalAgent(row.project, row.agent)
        return
      case 'terminal-task':
        openResearchTerminalTask(row.project, row.task)
        return
      case 'space':
        openResearchSpace(row.project, row.space)
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const root = rootRef.current
    const target = event.target
    // Why the containment check: React also delivers keys from menus portaled out of the tree.
    if (!root || !(target instanceof Element) || !root.contains(target)) {
      return
    }
    // Why only on the row itself: in a field or on a button inside a row, Alt+arrow is theirs.
    if (
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      (event.key === 'ArrowUp' || event.key === 'ArrowDown')
    ) {
      const row = target.closest('[role=treeitem]')
      if (row === target && row instanceof HTMLElement) {
        if (order.onMoveKey(row.dataset.treeId ?? null, event.key)) {
          event.preventDefault()
        }
      }
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return
    }
    // Why: a field in a row keeps its own keys; only its Up and Down leave it for the next row.
    if (
      (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
      !(target.hasAttribute('data-tree-nav') && /^Arrow(Up|Down)$/.test(event.key))
    ) {
      return
    }
    const item = target.closest('[role=treeitem]')
    if (!(item instanceof HTMLElement)) {
      return
    }
    // Why: Enter on a button inside a row is that button's own, not the row's.
    if (target !== item && (event.key === 'Enter' || event.key === ' ')) {
      return
    }
    const action = researchTreeKeyAction(rows, item.dataset.treeId ?? null, event.key)
    if (!action) {
      return
    }
    event.preventDefault()
    if (action.kind === 'focus') {
      setFocusedId(action.id)
      focusTreeRow(root, action.id)
    } else if (action.kind === 'open') {
      setResearchSidebarTreeOpen(action.id, action.open)
    } else {
      const row = rows.find((entry) => entry.id === action.id)
      if (row) {
        activate(row)
      }
    }
  }

  const handlers: RowHandlers = {
    tabStopId,
    onFocusRow: setFocusedId,
    onActivate: activate,
    onToggle: toggle
  }
  const place = {
    insideProject,
    activeView,
    activeProjectKey: activeProject?.key ?? null,
    hubSessionId,
    layout
  }
  const renderRow = (row: ResearchTreeRow): React.JSX.Element => (
    <TreeRowView
      key={row.id}
      row={row}
      place={researchTreeRowPlace(row, place)}
      activity={
        row.kind === 'project'
          ? (activity.get(row.project.key) ?? emptyResearchHomeActivity())
          : undefined
      }
      activeProjectKey={activeProject?.key ?? null}
      pickerOpen={pickerFor === row.id}
      onPickerOpenChange={(id, open) => setPickerFor(open ? id : null)}
      handlers={handlers}
    />
  )
  const sections = researchTreeSections(rows)
  return (
    <ResearchTreeGuideContext.Provider value={!pinned}>
      <ResearchTreeOrderContext.Provider value={order.api}>
        <div
          ref={rootRef}
          role="tree"
          aria-label={translate('research.tree.label', 'Projects')}
          className="relative flex flex-col gap-0.5"
          onKeyDown={onKeyDown}
        >
          {sections.map((section, index) => {
            if (section.kind === 'rows') {
              return (
                <div key={section.id} role="none" className="contents">
                  {section.rows.map(renderRow)}
                </div>
              )
            }
            const { header, children } = section
            const isActive = header.project.key === activeProject?.key
            return (
              <div key={section.id} role="none" className="contents">
                {sections[index - 1]?.kind === 'rows' ? (
                  <div role="none" className="my-2 h-px bg-worktree-sidebar-border" />
                ) : null}
                <div
                  role="none"
                  data-tree-project-group={header.project.key}
                  data-active={isActive ? 'true' : undefined}
                  className={cn(
                    // Why the negative margin: the inset surface reaches past the rows, which stay
                    // on the same line as every other project's.
                    '-mx-1 flex flex-col gap-0.5 rounded-xl px-1',
                    children.length > 0 && 'py-1',
                    isActive && 'bg-foreground/[0.035]',
                    index > 0 && sections[index - 1]?.kind === 'project' && 'mt-1'
                  )}
                >
                  {renderRow(header)}
                  {children.length > 0 ? (
                    <div role="none" className="relative flex flex-col gap-0.5">
                      <span
                        aria-hidden
                        data-tree-guide=""
                        className="pointer-events-none absolute inset-y-0.5 w-px bg-foreground/10"
                        style={{ left: TREE_GUIDE_LEFT_PX }}
                      />
                      {children.map(renderRow)}
                    </div>
                  ) : null}
                </div>
              </div>
            )
          })}
          <ResearchOrderDropLine line={order.line} />
        </div>
        <ResearchOrderLiveRegion />
      </ResearchTreeOrderContext.Provider>
      {syncIssue ? (
        <p role="alert" className="px-2 pt-2 text-xs text-destructive">
          {syncIssue}
        </p>
      ) : null}
    </ResearchTreeGuideContext.Provider>
  )
}
