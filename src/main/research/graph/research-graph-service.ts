import { readFile } from 'node:fs/promises'
import { readGraph, updateGraph } from '../../../research-harness/research-graph-records.mjs'
import { DEFAULT_AGENT_SLOTS } from '../../../research-harness/research-graph-schema.mjs'
import { checkCriteria } from '../../../research-harness/research-graph-verify.mjs'
import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-environment'
import {
  emptyResearchGraphScheduleDocument,
  researchGraphScheduleDocumentSchema,
  type ResearchGraphSchedule
} from '../../../shared/research/research-graph-schedule'
import type { ResearchWatchOwner } from '../../../shared/research/research-run-watch'
import {
  DEFAULT_RESEARCH_WATCH_WAKE_MODE,
  type ResearchWatchWakeMode
} from '../../../shared/research/research-watch-wake-mode'
import { prependOrcaCliDirToChildPath } from '../../cli/orca-cli-child-path'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { readResearchGpuAgentStatus } from '../research-gpu-agent-api'
import { createResearchJsonDocumentStore } from '../research-json-document-store'
import {
  deliverResearchWatchMessage,
  notifyResearchWatchEvent
} from '../research-run-watch-delivery'
import { createGraphAgentLauncher } from './research-graph-agent-launcher'
import { createGraphRunLauncher } from './research-graph-run-launcher'
import {
  createResearchGraphScheduler,
  type ResearchGraphScheduler
} from './research-graph-scheduler'
import { clearResearchGraphScope, setResearchGraphScope } from './research-graph-scope-index'

// Starts the graph scheduler on this host (orcad or the desktop's main process), the way the
// watch service starts: one pass every 15 s, one pass at a time, and one right after a graph is
// tracked or changed.

const TICK_MS = 15_000
const MAX_HANDOFF_BYTES = 256 * 1024

export const researchGraphScheduleStore = createResearchJsonDocumentStore({
  fileName: 'graph-schedules.json',
  schema: researchGraphScheduleDocumentSchema,
  empty: emptyResearchGraphScheduleDocument,
  label: 'Research graph schedules'
})

export type ResearchGraphServiceOptions = {
  getRuntime: () => OrcaRuntimeService | null
  getWakeMode?: () => ResearchWatchWakeMode | undefined
  getUserChains?: () => unknown
  /** The harness CLI this host ships, for `run exec`. */
  harnessCli: () => string | null
}

let scheduler: ResearchGraphScheduler | null = null
let tickTimer: ReturnType<typeof setInterval> | null = null
let running: Promise<void> | null = null
let rerun = false

/** What a `run exec` child gets: Node mode under Electron, this app's CLI first on PATH. */
function runChildEnv(): NodeJS.ProcessEnv {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') {
      env[key] = value
    }
  }
  if (process.versions.electron) {
    env.ELECTRON_RUN_AS_NODE = '1'
  }
  if (hasAppEnvironment()) {
    const app = getAppEnvironment()
    const userDataPath = app.getPath('userData')
    env.ORCA_USER_DATA_PATH = userDataPath
    const launcher = prependOrcaCliDirToChildPath(env, {
      isPackaged: app.isPackaged(),
      userDataPath,
      resourcesPath: process.resourcesPath ?? null
    })
    if (launcher) {
      env.ORCA_CLI_COMMAND = launcher
    }
  }
  // Why: the host launches these Runs, not an agent; no chat identity rides along.
  for (const key of [
    'ORCA_AGENT_SESSION_ID',
    'ORCA_PANE_KEY',
    'ORCA_TERMINAL_HANDLE',
    'CLAUDECODE'
  ]) {
    delete env[key]
  }
  return env
}

/** Free GPUs on a server from this host's GPU budget (`aster gpu status`); null when unknown. */
async function gpuFree(server: string | null): Promise<number | null> {
  const status = await readResearchGpuAgentStatus({}).catch(() => null)
  const servers = status?.servers ?? []
  const wanted = server?.toLowerCase()
  const match = wanted
    ? servers.find((entry) => entry.server.toLowerCase() === wanted || entry.targetId === server)
    : servers.length === 1
      ? servers[0]
      : undefined
  return match?.availableGpus ?? null
}

async function readText(path: string): Promise<string | null> {
  try {
    const text = await readFile(path, 'utf8')
    return text.slice(0, MAX_HANDOFF_BYTES)
  } catch {
    return null
  }
}

export function startResearchGraphService(options: ResearchGraphServiceOptions): void {
  if (tickTimer) {
    return
  }
  const runs = createGraphRunLauncher({ harnessCli: options.harnessCli, childEnv: runChildEnv })
  const agents = createGraphAgentLauncher({
    runtime: options.getRuntime,
    userChains: () => options.getUserChains?.() ?? undefined
  })
  scheduler = createResearchGraphScheduler({
    now: () => new Date(),
    store: researchGraphScheduleStore,
    advance: {
      readGraph,
      updateGraph: (project, id, change) => updateGraph(project, id, change),
      launchRun: runs.launchRun,
      checkRun: runs.checkRun,
      launchAgent: agents.launchAgent,
      checkAgent: agents.checkAgent,
      readText,
      checkCriteria: (project, criteria) => checkCriteria(project, criteria),
      setScope: setResearchGraphScope,
      clearScope: clearResearchGraphScope
    },
    gpuStatus: gpuFree,
    agentSlots: () => DEFAULT_AGENT_SLOTS,
    wake: () => {
      const runtime = options.getRuntime()
      return {
        mode: options.getWakeMode?.() ?? DEFAULT_RESEARCH_WATCH_WAKE_MODE,
        deliver: async (owner, operationId, text) =>
          runtime
            ? deliverResearchWatchMessage(runtime, owner, operationId, text, 'steer-or-hold')
            : { state: 'retry', detail: 'the host runtime is not ready' },
        notify: async (title, body, project) => {
          if (runtime) {
            await notifyResearchWatchEvent(runtime, title, body, {
              kind: 'graph',
              project,
              worktreeId: null
            })
          }
        }
      }
    }
  })
  tickTimer = setInterval(() => void runResearchGraphPass(), TICK_MS)
  tickTimer.unref?.()
  void runResearchGraphPass()
}

/** One pass at a time; a call during a pass asks for exactly one more. */
export async function runResearchGraphPass(): Promise<void> {
  if (!scheduler) {
    return
  }
  if (running) {
    rerun = true
    return running
  }
  const current = scheduler
  running = (async () => {
    do {
      rerun = false
      await current
        .pass()
        .catch((error: unknown) => console.warn('[research-graph] pass failed', error))
    } while (rerun)
  })().finally(() => {
    running = null
  })
  return running
}

/** Asks this host to schedule a graph, then runs a pass. */
export async function trackResearchGraph(input: {
  project: string
  graphId: string
  owner: ResearchWatchOwner | null
}): Promise<ResearchGraphSchedule | null> {
  if (!scheduler) {
    return null
  }
  const schedule = await scheduler.track(input)
  void runResearchGraphPass()
  return schedule
}

export function researchGraphServiceRunning(): boolean {
  return scheduler !== null
}

export function researchGraphsKeepHostBusy(): boolean {
  return scheduler?.keepsHostBusy() ?? false
}

/** Test seam: stops the timer and forgets the scheduler. */
export function stopResearchGraphServiceForTests(): void {
  if (tickTimer) {
    clearInterval(tickTimer)
  }
  tickTimer = null
  scheduler = null
  running = null
  rerun = false
}
