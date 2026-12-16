import { getSshTargetIdForExecutionHost } from '../../../../shared/execution-host'
import {
  projectKeyFromSlurmComment,
  runNameFromSlurmComment
} from '../../../../shared/research/research-gpu-policy'
import { buildSlurmLogTailCommand } from '../../../../shared/research/research-slurm-job-log'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { persistAgentLaunchTabOrder } from '@/lib/launch-agent-tab-order'
import { resolveTerminalWorktreeRoute } from '@/lib/terminal-worktree-route'
import { isWebRuntimeSessionActive } from '@/runtime/web-runtime-session-environment'
import { openClaimRun } from './research-claims-open-run'
import type { ResearchComputeJobEntry } from './research-compute-usage'
import type { ResearchHomeProject, ResearchHomeWorkspace } from './research-home-projects'
import { openResearchPanel } from './research-panel-dock-store'
import { openResearchProjectHub } from './research-sidebar-open'
import { startResearchTerminalInBackground } from './research-terminal-launch'
import { useResearchRecords } from './research-records-store'

type JobProject = { project: ResearchHomeProject; workspace: ResearchHomeWorkspace | null }

function projectKeyMatches(homeKey: string, jobKey: string): boolean {
  // Why the prefix: a checkout-scoped project's key is `project:<id>::setup:<repo>`.
  return homeKey === jobKey || homeKey.startsWith(`${jobKey}::`)
}

function onTarget(workspace: ResearchHomeWorkspace, targetId: string): boolean {
  return getSshTargetIdForExecutionHost(workspace.executionHostId) === targetId
}

/** The open project a job belongs to: the folder it ran in, else the project its Run was filed under. */
export function researchJobProject(
  projects: readonly ResearchHomeProject[],
  entry: ResearchComputeJobEntry
): JobProject | null {
  const attributed = entry.attribution?.workspace
  if (attributed) {
    for (const project of projects) {
      const workspace = project.workspaces.find(
        (candidate) => candidate.path === attributed.path && onTarget(candidate, entry.targetId)
      )
      if (workspace) {
        return { project, workspace }
      }
    }
  }
  const key = attributed?.projectKey ?? projectKeyFromSlurmComment(entry.job.comment)
  const project = key ? projects.find((candidate) => projectKeyMatches(candidate.key, key)) : null
  return project
    ? { project, workspace: project.workspaces.find((w) => onTarget(w, entry.targetId)) ?? null }
    : null
}

/** The `experiment/run` a `gpu submit --link-run` job was tagged with. */
export function researchJobRunReference(entry: ResearchComputeJobEntry): string | null {
  return runNameFromSlurmComment(entry.job.comment)
}

/**
 * Opens the Run a job is linked to in the Runs panel of its project, where its log is. False when
 * the job has no Run, its project is not open, or no Experiment here holds that Run.
 */
export async function openResearchJobRun(
  entry: ResearchComputeJobEntry,
  projects: readonly ResearchHomeProject[]
): Promise<boolean> {
  const reference = researchJobRunReference(entry)
  const owner = reference ? researchJobProject(projects, entry) : null
  if (!reference || !owner) {
    return false
  }
  await useResearchRecords.getState().load()
  const slug = reference.slice(0, reference.indexOf('/'))
  const experiment = useResearchRecords
    .getState()
    .document?.experiments.find(
      (candidate) =>
        !candidate.archived &&
        candidate.catalogSlug === slug &&
        owner.project.workspaces.some((workspace) => workspace.id === candidate.workspaceId)
    )
  const workspace = owner.project.workspaces.find((entry) => entry.id === experiment?.workspaceId)
  if (!experiment || !workspace) {
    return false
  }
  openResearchProjectHub(workspace)
  return openClaimRun(experiment, reference)
}

/** Where a job's log can be followed: a workspace of an open project on the job's own server. */
export function researchJobTerminalWorkspace(
  projects: readonly ResearchHomeProject[],
  entry: ResearchComputeJobEntry
): JobProject | null {
  const owner = researchJobProject(projects, entry)
  if (owner?.workspace) {
    return { project: owner.project, workspace: owner.workspace }
  }
  for (const project of projects) {
    const workspace = project.workspaces.find((candidate) => onTarget(candidate, entry.targetId))
    if (workspace) {
      return { project, workspace }
    }
  }
  return null
}

/**
 * A Terminal panel on the job's server that follows the log. Null when no terminal could be made
 * there (a paired server opens its own, and this window cannot tell it what to run).
 */
export function openResearchJobLogTerminal(
  entry: ResearchComputeJobEntry,
  path: string,
  projects: readonly ResearchHomeProject[]
): { tabId: string } | null {
  const target = researchJobTerminalWorkspace(projects, entry)
  if (!target?.workspace) {
    return null
  }
  const { project, workspace } = target
  const state = useAppStore.getState()
  const route = resolveTerminalWorktreeRoute(state, workspace.id)
  if (isWebRuntimeSessionActive(route?.runtimeEnvironmentId)) {
    return null
  }
  const tab = state.createTab(workspace.id, undefined, undefined, {
    activate: false,
    recordInteraction: false,
    quickCommandLabel: translate('research.compute.jobLog.tabLabel', 'Log {{id}}', {
      id: entry.job.jobId
    }),
    pendingStartup: { command: buildSlurmLogTailCommand(path) }
  })
  persistAgentLaunchTabOrder(workspace.id, tab.id)
  startResearchTerminalInBackground(workspace.id, tab.id)
  openResearchPanel({ kind: 'terminal', target: tab.id }, { projectKey: project.key })
  openResearchProjectHub(workspace)
  return { tabId: tab.id }
}
