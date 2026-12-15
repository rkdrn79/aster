import { placementServerFromSample } from '../../../shared/research/research-remote-capacity'
import type { ResearchGpuAllServersStatus } from '../../../shared/research/research-gpu-agent-status'
import {
  researchRemoteRunCancelSchema,
  researchRemoteRunLaunchSchema,
  researchRemoteRunRequestSchema,
  type ResearchPlacementServer,
  type ResearchRemoteRunCancelled,
  type ResearchRemoteRunLaunched,
  type ResearchRemoteRunPlanResult
} from '../../../shared/research/research-remote-run'
import {
  buildSlurmSubmitCommand,
  parseSlurmSubmitOutput,
  researchSlurmJobRequestSchema
} from '../../../shared/research/research-slurm-actions'
import { listRegisteredSshTargets } from '../../ssh/targets/ssh-target-registry'
import { sampleResearchComputeHost } from '../research-compute-sample'
import { runResearchComputeCommand } from '../research-compute-transport'
import { readResearchGpuPolicy } from '../research-gpu-policy-repository'
import {
  readResearchGpuHostBudget,
  submitResearchSlurmJobWithBudget
} from '../research-gpu-scheduler'
import { createLocalHostOps, createShellHostOps, sshHostRunner } from './research-host-ops'
import type { ResearchRemoteRunDeps, ResearchRemoteTarget } from './research-remote-run-deps'
import { cancelRemoteRun } from './research-remote-run-cancel'
import { createResearchRemoteHarness } from './research-remote-run-harness'
import {
  acceptedRemoteLaunch,
  carryOutRemoteLaunch,
  prepareRemoteLaunch
} from './research-remote-run-launch'
import { planRemoteRun } from './research-remote-run-plan'
import {
  addResearchRemoteActiveRun,
  readResearchRemoteActiveRuns,
  removeResearchRemoteActiveRun,
  researchRemoteRunKey,
  updateResearchRemoteActiveRun
} from './research-remote-run-store'
import { syncRemoteRun } from './research-remote-run-sync'
import { publishResearchRunEnd } from '../workers/research-run-end-events'

/** Where the desktop keeps the harness it ships to servers; set once at startup. */
let harnessDirectory: (() => string) | null = null

export function setResearchRemoteHarnessDirectory(directory: () => string): void {
  harnessDirectory = directory
}

function sameName(a: string | undefined, b: string): boolean {
  return a?.toLowerCase() === b.toLowerCase()
}

function sshTargets(): ResearchRemoteTarget[] {
  return listRegisteredSshTargets()
    .filter((target) => !target.owner)
    .map((target) => ({ id: target.id, label: target.label, configHost: target.configHost }))
}

function findSshTarget(name: string): ResearchRemoteTarget | undefined {
  const targets = sshTargets()
  return (
    targets.find((target) => target.id === name) ??
    targets.find((target) => sameName(target.label, name)) ??
    targets.find((target) => sameName(target.configHost, name))
  )
}

const WAIT_PROBE_TIMEOUT_MS = 30_000

/** The deps a launch uses on a real desktop: SSH to the servers, the app's own GPU limits. */
export function createDesktopRemoteRunDeps(homeTargetId: string | null): ResearchRemoteRunDeps {
  const homeLabel =
    homeTargetId === null
      ? 'this computer'
      : (sshTargets().find((target) => target.id === homeTargetId)?.label ?? homeTargetId)
  return {
    now: () => new Date(),
    home: {
      ops:
        homeTargetId === null
          ? createLocalHostOps(homeLabel)
          : createShellHostOps(homeLabel, sshHostRunner(homeTargetId)),
      targetId: homeTargetId,
      label: homeLabel
    },
    listTargets: sshTargets,
    findTarget: findSshTarget,
    opsFor: (targetId, label) => createShellHostOps(label, sshHostRunner(targetId)),
    sample: (targetId) => sampleResearchComputeHost({ targetId, workspacePaths: [], dial: true }),
    budget: async (targetId) => {
      const policy = await readResearchGpuPolicy()
      const host = policy.hosts.find((entry) => entry.targetId === targetId)
      if (!host) {
        return null
      }
      const read = await readResearchGpuHostBudget(targetId, true)
      const used = read.status === 'ok' && read.budget ? read.budget.usedGpus : null
      return {
        maxGpus: host.maxGpus,
        usedGpus: used,
        availableGpus: used === null ? null : Math.max(0, host.maxGpus - used)
      }
    },
    estimateWait: async (targetId, request) => {
      const job = researchSlurmJobRequestSchema.parse({
        workDir: '/tmp',
        run: { kind: 'command', command: 'true' },
        gpus: request.gpus,
        timeLimit: request.timeLimit,
        partition: request.partition
      })
      const result = await runResearchComputeCommand(
        targetId,
        true,
        buildSlurmSubmitCommand(job, true),
        WAIT_PROBE_TIMEOUT_MS
      )
      if (result.status !== 'ok') {
        return null
      }
      const parsed = parseSlurmSubmitOutput(result.stdout, true)
      const start = parsed.estimate ? Date.parse(parsed.estimate.startTime) : Number.NaN
      return Number.isFinite(start) ? Math.max(0, Math.round((start - Date.now()) / 1000)) : null
    },
    slurmSubmit: async (submission) => {
      const policy = await readResearchGpuPolicy()
      const project = policy.projects.find(
        (entry) =>
          entry.targetId === submission.targetId &&
          sameName(entry.projectName, submission.projectName)
      )
      const request = researchSlurmJobRequestSchema.parse({
        workDir: submission.workDirectory,
        run: { kind: 'script', scriptPath: submission.script },
        jobName: submission.jobName,
        partition: submission.partition,
        gpus: submission.gpus,
        cpusPerTask: submission.cpus,
        memory: submission.memory,
        timeLimit: submission.timeLimit
      })
      const result = await submitResearchSlurmJobWithBudget(
        {
          targetId: submission.targetId,
          request,
          testOnly: false,
          projectKey: project?.projectKey,
          dial: true
        },
        { outputPath: submission.outputPath, runName: submission.runName }
      )
      return result.ok && result.jobId
        ? { ok: true, jobId: result.jobId, held: result.held, message: result.message }
        : { ok: false, message: result.message }
    },
    harness: () => {
      if (!harnessDirectory) {
        throw new Error('This build does not include the research harness.')
      }
      return createResearchRemoteHarness(harnessDirectory())
    }
  }
}

/** `--dry-run` and the check before a launch: where the Run would go and what is true there. */
export function planResearchRemoteRun(
  params: unknown,
  homeTargetId: string | null
): Promise<ResearchRemoteRunPlanResult> {
  return planRemoteRun(
    createDesktopRemoteRunDeps(homeTargetId),
    researchRemoteRunRequestSchema.parse(params)
  )
}

const inFlight = new Set<Promise<void>>()

/**
 * Accepts a launch once the plan and the approval allow it, then carries the code over and starts
 * it in the background; the home Run's record follows each step and ends failed if one breaks.
 */
export async function launchResearchRemoteRun(
  params: unknown,
  homeTargetId: string | null
): Promise<ResearchRemoteRunLaunched> {
  const launch = researchRemoteRunLaunchSchema.parse(params)
  const deps = createDesktopRemoteRunDeps(homeTargetId)
  const prepared = await prepareRemoteLaunch(deps, launch)
  const work = carryOutRemoteLaunch(deps, launch, prepared, {
    register: addResearchRemoteActiveRun
  })
    .then(() => syncResearchRemoteRuns())
    .catch((error: unknown) => {
      console.warn('[research-remote] launch failed', error)
    })
    .finally(() => inFlight.delete(work))
  inFlight.add(work)
  return acceptedRemoteLaunch(launch, prepared)
}

/** `run cancel` for a Run this desktop carried to another server. */
export function cancelResearchRemoteRun(
  params: unknown,
  homeTargetId: string | null
): Promise<ResearchRemoteRunCancelled> {
  return cancelRemoteRun(
    createDesktopRemoteRunDeps(homeTargetId),
    researchRemoteRunCancelSchema.parse(params)
  )
}

/** `gpu status --all`: every SSH server this desktop knows, with free GPUs, queue and budget. */
export async function readResearchGpuAllServers(
  homeTargetId: string | null
): Promise<ResearchGpuAllServersStatus> {
  const deps = createDesktopRemoteRunDeps(homeTargetId)
  const servers: ResearchPlacementServer[] = await Promise.all(
    deps.listTargets().map(async (target) => {
      const sample = await deps.sample(target.id).catch(() => null)
      const budget = await deps.budget(target.id).catch(() => null)
      return placementServerFromSample({
        name: target.label,
        targetId: target.id,
        home: target.id === homeTargetId,
        chosen: false,
        sample,
        message: sample ? null : 'did not answer',
        waitSeconds: null,
        budget
      })
    })
  )
  return {
    servers,
    note: servers.length
      ? null
      : 'No SSH servers are set up in Aster yet. Add one in Settings > SSH.'
  }
}

// ---------------------------------------------------------------------------------------------
// Results back: while this desktop runs, each Run it carried is copied home on an interval.

const SYNC_INTERVAL_MS = 30_000
let syncing = false
let syncTimer: ReturnType<typeof setInterval> | null = null

function syncDeps() {
  return {
    now: () => new Date(),
    homeOps: (homeTargetId: string | null) =>
      homeTargetId === null
        ? createLocalHostOps('this computer')
        : createShellHostOps(
            sshTargets().find((target) => target.id === homeTargetId)?.label ?? homeTargetId,
            sshHostRunner(homeTargetId)
          ),
    opsFor: (targetId: string, label: string) => createShellHostOps(label, sshHostRunner(targetId))
  }
}

/** One pass over every Run in flight. Safe to call at any time; passes never overlap. */
export async function syncResearchRemoteRuns(): Promise<void> {
  if (syncing) {
    return
  }
  syncing = true
  try {
    const deps = syncDeps()
    for (const run of await readResearchRemoteActiveRuns()) {
      if (run.mirrorId) {
        // A mirror Run is the home orcad's to follow, through the relay.
        continue
      }
      const key = researchRemoteRunKey(run)
      try {
        const result = await syncRemoteRun(deps, run)
        await (result.ended
          ? removeResearchRemoteActiveRun(key)
          : updateResearchRemoteActiveRun(key, () => result.run))
        // Why only a home on this computer: the Run's records are on this host to be announced.
        if (result.end && run.homeTargetId === null) {
          await publishResearchRunEnd({
            project: run.project,
            experiment: run.experiment,
            run: `${run.experiment}/${run.runId}`,
            ...result.end,
            source: 'remote'
          }).catch(() => undefined)
        }
      } catch (error) {
        // Why keep it: the server or the home host may be unreachable for a while; the Run is not lost.
        const message = error instanceof Error ? error.message : String(error)
        await updateResearchRemoteActiveRun(key, (current) => ({
          ...current,
          lastError: message.slice(0, 1000)
        })).catch(() => undefined)
      }
    }
  } finally {
    syncing = false
  }
}

/** Starts the interval, and one pass now for Runs that were in flight when the app last closed. */
export function startResearchRemoteRunSync(): void {
  if (syncTimer) {
    return
  }
  syncTimer = setInterval(() => {
    void syncResearchRemoteRuns()
  }, SYNC_INTERVAL_MS)
  syncTimer.unref?.()
  void syncResearchRemoteRuns()
}
