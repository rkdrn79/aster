import { getRepoExecutionHostId, isLocalExecutionHost } from '../../../shared/execution-host'
import type { ResearchWorkerEntry } from '../../../shared/research/research-inbox'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import { organizeResearchHostRuns } from '../research-host-records-experiment'
import { resolveResearchProjectRoot, type ResearchProjectRoot } from '../research-project-files'
import {
  createHostWorkerLauncher,
  readHostProviderSignIns,
  reviewerProviderOnHost,
  type HostProviderSignIns,
  type HostWorkerProvider
} from './research-host-worker-launch'
import { setResearchRunEndWorktreeResolver } from './research-run-end-events'
import {
  createResearchWorkerService,
  type HostResearchProject,
  type ResearchWorkerService
} from './research-worker-service'
import type { WorkerTarget } from './research-worker-spec'

// The worker service on a real host (docs/ASTER-MAC-OFF.md D2): orcad on a server, the desktop's
// main process for this computer's projects. The service itself, with its injected world, is in
// research-worker-service.ts; this binds it to the host's runtime and exposes what the RPC
// methods and the host's keep-alive read.

const PROJECTS_CACHE_MS = 60_000

export type ResearchWorkerServiceOptions = {
  getRuntime: () => OrcaRuntimeService | null
  getUserChains?: () => unknown
  /** The harness CLI this host ships. */
  harnessCli: () => string | null
}

let service: ResearchWorkerService | null = null
let runtimeGetter: () => OrcaRuntimeService | null = () => null

function requireRuntime(): OrcaRuntimeService {
  const runtime = runtimeGetter()
  if (!runtime) {
    throw new ResearchRemoteRefusal('The host runtime is not ready.')
  }
  return runtime
}

/** Every workspace this host shows: each repo's checkouts, for the figures an agent draws there. */
export function hostResearchProjectLister(
  getRuntime: () => OrcaRuntimeService | null
): () => Promise<HostResearchProject[]> {
  let cache: { at: number; projects: HostResearchProject[] } | null = null
  return async () => {
    if (cache && Date.now() - cache.at < PROJECTS_CACHE_MS) {
      return cache.projects
    }
    const runtime = getRuntime()
    const projects = new Map<string, HostResearchProject>()
    for (const repo of runtime?.listVisibleRepos() ?? []) {
      // Why not: a repo on an SSH host is another host's project, and its own orcad owns it.
      if (!isLocalExecutionHost(getRepoExecutionHostId(repo))) {
        continue
      }
      projects.set(repo.path, { project: repo.path, worktreeId: null })
      try {
        const listing = await runtime!.listManagedWorktrees(`id:${repo.id}`, 100)
        for (const worktree of listing.worktrees) {
          projects.set(worktree.path, { project: worktree.path, worktreeId: worktree.id })
        }
      } catch {
        // A repo whose checkouts cannot be listed still has its own folder.
      }
    }
    cache = { at: Date.now(), projects: [...projects.values()] }
    return cache.projects
  }
}

export function startResearchWorkerService(options: ResearchWorkerServiceOptions): void {
  if (service) {
    return
  }
  runtimeGetter = options.getRuntime
  const launcher = createHostWorkerLauncher({
    runtime: options.getRuntime,
    userChains: () => options.getUserChains?.() ?? undefined
  })
  const settings = () => requireRuntime().requireStore().getSettings()
  const signIns = (): HostProviderSignIns => {
    const runtime = options.getRuntime()
    return runtime ? readHostProviderSignIns(runtime) : { claude: 'unknown', codex: 'unknown' }
  }
  const disabledAgents = () => settings().disabledTuiAgents
  const rootFor = async (project: HostResearchProject): Promise<ResearchProjectRoot> =>
    resolveResearchProjectRoot(requireRuntime(), `path:${project.project}`)
  setResearchRunEndWorktreeResolver(async (project) => {
    try {
      return (await requireRuntime().resolveRuntimeFileTarget(`path:${project}`)).worktree.id
    } catch {
      return null
    }
  })
  service = createResearchWorkerService({
    listProjects: hostResearchProjectLister(options.getRuntime),
    rootFor,
    launcher,
    signIns,
    disabledAgents,
    defaultAgent: () => settings().defaultTuiAgent,
    targets: {
      harnessCli: options.harnessCli,
      defaultAgent: () => settings().defaultTuiAgent,
      reviewerProvider: (author): HostWorkerProvider =>
        reviewerProviderOnHost(author, { signIns: signIns(), disabledAgents: disabledAgents() })
          .provider
    },
    organize: async (worktreeId, run) =>
      organizeResearchHostRuns(
        await resolveResearchProjectRoot(requireRuntime(), `id:${worktreeId}`),
        { run }
      )
  })
  service.start()
}

export function researchWorkersKeepHostBusy(): boolean {
  return service?.keepsHostBusy() ?? false
}

export function researchWorkerServiceRunning(): boolean {
  return service !== null
}

export async function listResearchWorkers(
  runtime: OrcaRuntimeService,
  params: { worktree?: string }
): Promise<{ workers: ResearchWorkerEntry[]; supported: true }> {
  if (!service) {
    throw new ResearchRemoteRefusal('This host has not started its worker service yet.')
  }
  if (!params.worktree) {
    return { workers: await service.list(), supported: true }
  }
  const root = await resolveResearchProjectRoot(runtime, params.worktree)
  return { workers: await service.list({ project: root.path }), supported: true }
}

/** The person's start (the method checked who is asking). */
export async function startResearchWorker(
  runtime: OrcaRuntimeService,
  params: { worktree: string; target: WorkerTarget; expectedHash?: string }
): Promise<{ workers: ResearchWorkerEntry[] }> {
  if (!service) {
    throw new ResearchRemoteRefusal('This host has not started its worker service yet.')
  }
  const root = await resolveResearchProjectRoot(runtime, params.worktree)
  const target = await runtime.resolveRuntimeFileTarget(params.worktree)
  return {
    workers: await service.startPerson({
      project: { project: root.path, worktreeId: target.worktree.id },
      target: params.target,
      expectedHash: params.expectedHash
    })
  }
}

/** Test seam: stops the timer and forgets the service. */
export function stopResearchWorkerServiceForTests(): void {
  service?.stop()
  service = null
  runtimeGetter = () => null
}
