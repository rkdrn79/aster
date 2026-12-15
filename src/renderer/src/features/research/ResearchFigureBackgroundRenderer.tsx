import { useEffect } from 'react'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/resolved-worktree-execution-host'
import {
  bindFigureRendererToLeader,
  createFigureBackgroundSession
} from './research-figure-background-session'
import { buildResearchHomeProjects } from './research-home-projects'
import { projectOwnerKey, type ProjectFileOwner } from './research-project-files'
import { useResearchRecords } from './research-records-store'

/** Projects looked after at once, most recently opened first; each costs a look every 15 s. */
const MAX_PROJECTS = 24

/** Every research project Aster knows on this computer or a connected host. */
export function figureProjectOwners(state: AppState): ProjectFileOwner[] {
  const owners = new Map<string, ProjectFileOwner>()
  const add = (owner: ProjectFileOwner): void => {
    if (owners.size < MAX_PROJECTS && owner.workspacePath) {
      owners.set(projectOwnerKey(owner), owner)
    }
  }
  if (state.activeWorktreeId) {
    const hostId = getResolvedExecutionHostIdForWorktree(state, state.activeWorktreeId)
    const workspace = Object.values(state.worktreesByRepo)
      .flat()
      .find((entry) => entry.id === state.activeWorktreeId)
    if (hostId && workspace) {
      add({ hostId, workspaceId: workspace.id, workspacePath: workspace.path })
    }
  }
  for (const experiment of useResearchRecords.getState().document?.experiments ?? []) {
    if (!experiment.archived && experiment.workspaceId && experiment.hostId) {
      add({
        hostId: experiment.hostId,
        workspaceId: experiment.workspaceId,
        workspacePath: experiment.workspacePath
      })
    }
  }
  for (const project of buildResearchHomeProjects(state)) {
    for (const workspace of project.workspaces) {
      const hostId = getResolvedExecutionHostIdForWorktree(state, workspace.id)
      if (hostId) {
        add({ hostId, workspaceId: workspace.id, workspacePath: workspace.path })
      }
    }
  }
  return [...owners.values()]
}

/** What kind of window offers to render: the main window leads over a project window. */
export type FigureRendererKind = 'app' | 'window' | 'side'

/**
 * Renders figure previews with no Figures page open, for agents drawing on any project Aster
 * knows (this computer or a server): watches scenes, debounces, renders off-screen through the
 * editor's own export, answers `figures preview` requests, starts an art director an agent asks
 * for only when the host that owns the project cannot (the host starts it itself from the
 * figure's record, see research-figure-critic-host.ts), and stamps each project so the harness knows it is here. Mounted by the main window and by
 * every project window; the main process elects one of them leader and ticks only it, so exactly
 * one renderer runs app-wide, and another takes over when it closes.
 */
export default function ResearchFigureBackgroundRenderer({
  kind = 'app'
}: {
  kind?: FigureRendererKind
}): null {
  useEffect(() => {
    const api = window.api.researchFigures
    const onBackgroundTick = api?.onBackgroundTick
    if (!onBackgroundTick || !api.renderExports) {
      return
    }
    return bindFigureRendererToLeader({ onBackgroundTick }, kind, () =>
      createFigureBackgroundSession({
        owners: () => figureProjectOwners(useAppStore.getState()),
        runner: {
          render: async (target, options) => {
            const { renderFigureInBackground } = await import('./research-figure-background-render')
            return renderFigureInBackground(target, options)
          },
          report: async (target, failure) => {
            try {
              const { reportFigureRenderFailure } =
                await import('./research-figure-background-report')
              await reportFigureRenderFailure(target, failure)
            } catch {
              // Why quiet: a host that is unreachable cannot be told anything either.
            }
          }
        },
        startCritic: (request) => {
          // Why here and not on a page: an agent asked for its art director whichever page is open.
          // The host starts it when it can; `startWantedFigureCritic` leaves it to the host then.
          void import('./research-figure-critic').then(({ startWantedFigureCritic }) =>
            startWantedFigureCritic(request)
          )
        }
      })
    )
  }, [kind])
  return null
}
