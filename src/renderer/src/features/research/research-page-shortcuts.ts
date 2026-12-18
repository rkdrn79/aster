import { useAppStore } from '@/store'
import {
  buildResearchHomeProjects,
  findResearchActiveProject,
  type ResearchHomeProject
} from './research-home-projects'
import {
  openResearchHome,
  openResearchView,
  selectResearchInsideProject,
  type ResearchPage
} from './research-navigation'
import { openResearchExperiments, openResearchSpace } from './research-sidebar-open'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'
import {
  researchPageShortcutTarget,
  type ResearchPageShortcut
} from './research-page-shortcut-order'

/** Where a project the sidebar cannot name (a bare folder) still goes: the full page. */
const FULL_PAGES: Record<ResearchPageShortcut, ResearchPage> = {
  chat: 'research-hub',
  experiments: 'research-experiments',
  writing: 'research-writing',
  figures: 'research-figures',
  rebuttal: 'research-rebuttal',
  library: 'research-library'
}

/** A page of the open workspace when no project names it: its full page. */
export function openResearchFolderPage(target: ResearchPageShortcut): void {
  openResearchView(FULL_PAGES[target])
}

const HOME_PAGES = ['terminal', 'research-deadlines', 'research-compute'] as const

/** The open project, read from the store; the shortcut has no component to ask. */
export function openResearchProjectFromStore(): ResearchHomeProject | null {
  const state = useAppStore.getState()
  const projects = buildResearchHomeProjects(state)
  return findResearchActiveProject(
    projects,
    state.activeWorktreeId,
    state.activeWorkspaceExecutionHostId
  ).project
}

/**
 * Opens one page of a project the way its tree row does: Chat shows the hub, the rest open or
 * focus their panel in the hub's dock (a browser or phone opens the page, as the row does).
 */
export function openResearchProjectPage(
  project: ResearchHomeProject,
  target: ResearchPageShortcut
): void {
  if (target === 'chat') {
    openResearchView('research-hub')
  } else if (target === 'experiments') {
    openResearchExperiments(project)
  } else {
    openResearchSpace(project, target)
  }
}

/**
 * ⌘1… in Research: the sidebar's rows in the order it shows them (the person's own, hidden
 * spaces left out), opening panels rather than full pages.
 */
export function openResearchPageByIndex(index: number): void {
  const state = useAppStore.getState()
  if (state.activeView === 'settings') {
    return
  }
  if (selectResearchInsideProject(state)) {
    const target = researchPageShortcutTarget(index, useResearchSidebarTreeState.getState().order)
    if (!target) {
      return
    }
    const project = openResearchProjectFromStore()
    if (project) {
      openResearchProjectPage(project, target)
    } else {
      openResearchFolderPage(target)
    }
    return
  }
  const view = HOME_PAGES[index]
  if (view) {
    openResearchHome(view)
  }
}
