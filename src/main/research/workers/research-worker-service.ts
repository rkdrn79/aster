import { RESEARCH_PERSON_WORKER_KINDS } from '../../../shared/research/research-inbox'
import type { ResearchWorkerEntry } from '../../../shared/research/research-inbox'
import { buildFigureCriticPrompt } from '../../../shared/research/worker-prompts/figure-critic-prompt'
import { RESEARCH_SKILLS } from '../../../shared/research/worker-prompts/skill-pointers'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import type { ResearchProjectRoot } from '../research-project-files'
import {
  scanWantedCritics,
  writeCriticAddress,
  writeCriticFailure,
  type WantedCritic
} from './research-art-director'
import {
  hostWorkerAgent,
  launchHostWorkerWithFallback,
  reviewerProviderOnHost,
  type HostProviderSignIns,
  type HostWorkerSessionState
} from './research-host-worker-launch'
import { onResearchRunEnd } from './research-run-end-events'
import { createResearchRunOrganizer } from './research-run-organize-on-end'
import { readResearchWorkerLedger, workerEntryOf } from './research-worker-ledger'
import { createWorkerRows } from './research-worker-rows'
import type { WorkerSpec, WorkerTarget, WorkerTargetDeps } from './research-worker-spec'
import { buildWorkerSpecs } from './research-worker-targets'

// The host's worker service (docs/ASTER-MAC-OFF.md D2): starts Aster's own workers with no
// desktop window, keeps the ledger Background tasks and the phone read, and organizes a Run when
// it ends. One service runs on each host that owns projects: orcad on a server, the desktop's
// main process for this computer's projects, so a project has exactly one owner.

/** How often careful drawing's records are looked at for an art director nobody started. */
export const ART_DIRECTOR_SCAN_MS = 15_000
/** One art director per figure ask, and at most this many starts per project per hour. */
export const MAX_ART_DIRECTOR_STARTS_PER_HOUR = 6
const HOUR_MS = 60 * 60_000
/** A worker the host has not seen start working this long after it began is given up on. */

export type HostResearchProject = { project: string; worktreeId: string | null }

export type ResearchWorkerServiceDeps = {
  listProjects: () => Promise<HostResearchProject[]>
  rootFor: (project: HostResearchProject) => Promise<ResearchProjectRoot>
  launcher: {
    launch: Parameters<typeof launchHostWorkerWithFallback>[0]['launch']
    checkSession: (sessionId: string) => HostWorkerSessionState
  }
  targets: WorkerTargetDeps
  signIns: () => HostProviderSignIns
  disabledAgents: () => Iterable<unknown> | null | undefined
  defaultAgent: () => unknown
  /** Organizes one Run of a workspace on this host. */
  organize: (worktreeId: string, run: string) => Promise<unknown>
  now?: () => number
}

export function createResearchWorkerService(deps: ResearchWorkerServiceDeps) {
  const now = deps.now ?? Date.now
  const inFlight = new Set<string>()
  const rows = createWorkerRows({ now, checkSession: deps.launcher.checkSession })
  let timer: ReturnType<typeof setInterval> | null = null
  let scanning = false
  let stopOrganize: (() => void) | null = null

  const nowIso = (): string => new Date(now()).toISOString()

  // -------------------------------------------------------------------------------------------
  // The art director.

  async function startArtDirector(project: HostResearchProject, want: WantedCritic): Promise<void> {
    const root = await deps.rootFor(project)
    const author = hostWorkerAgent(deps.defaultAgent())
    const reviewer = reviewerProviderOnHost(author, {
      signIns: deps.signIns(),
      disabledAgents: deps.disabledAgents()
    })
    const row = rows.make({
      kind: 'art-director',
      label: `Art director · ${want.slug}`,
      startedBy: 'agent',
      worktreeId: project.worktreeId,
      subject: `art-director:${want.folder}/${want.slug}`,
      served: want.wantCritic,
      parentSessionId: want.askedBy,
      target: `${want.folder}/${want.slug}`
    })
    await rows.add(project.project, row)
    const launched = await launchHostWorkerWithFallback(deps.launcher, reviewer.provider, {
      project: project.project,
      origin: 'research-worker:art-director',
      category: 'figures',
      prompt: () => buildFigureCriticPrompt({ slug: want.slug, title: null }),
      skill: RESEARCH_SKILLS.figures
    })
    await rows.settle(project.project, row.id, launched)
    if (!launched.ok) {
      await writeCriticFailure(root, want, {
        message: `The art director could not start: ${launched.reason}`,
        at: nowIso()
      }).catch(() => undefined)
      return
    }
    try {
      await writeCriticAddress(root, want, {
        sessionId: launched.sessionId,
        agent: launched.agent,
        startedAt: nowIso()
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      await rows.change(project.project, row.id, (current) => ({
        ...current,
        detail: 'Started, but its address was not written.'
      }))
      await writeCriticFailure(root, want, {
        message: `The art director started, but its address could not be written: ${message}`,
        at: nowIso()
      }).catch(() => undefined)
    }
  }

  async function startWantedCritics(project: HostResearchProject): Promise<void> {
    const wanted = await scanWantedCritics(project.project, now()).catch(() => [])
    for (const want of wanted) {
      const key = `${project.project}|${want.folder}|${want.slug}|${want.wantCritic}`
      if (inFlight.has(key)) {
        continue
      }
      inFlight.add(key)
      try {
        const started = await readResearchWorkerLedger(project.project)
        // One critic per figure ask: a start the host already made for this ask is not repeated
        // (the chat may be running with only its address unwritten).
        if (
          started.some(
            (row) =>
              row.kind === 'art-director' &&
              row.served === want.wantCritic &&
              row.subject === `art-director:${want.folder}/${want.slug}`
          )
        ) {
          continue
        }
        const recent = started.filter(
          (row) => row.kind === 'art-director' && now() - Date.parse(row.startedAt) < HOUR_MS
        ).length
        if (recent >= MAX_ART_DIRECTOR_STARTS_PER_HOUR) {
          // Why say so: the agent would otherwise wait on an ask this host will not serve.
          const root = await deps.rootFor(project)
          await writeCriticFailure(root, want, {
            message: `This project already started ${MAX_ART_DIRECTOR_STARTS_PER_HOUR} art directors in the last hour. Ask again later, or review the figure yourself.`,
            at: nowIso()
          }).catch(() => undefined)
          continue
        }
        await startArtDirector(project, want)
      } catch (error) {
        console.warn('[research-workers] art director start failed', want.slug, error)
      } finally {
        inFlight.delete(key)
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // Passes.

  async function scan(): Promise<void> {
    if (scanning) {
      return
    }
    scanning = true
    try {
      for (const project of await deps.listProjects()) {
        await rows.refresh(project.project).catch(() => undefined)
        await startWantedCritics(project)
      }
    } catch (error) {
      console.warn('[research-workers] scan failed', error)
    } finally {
      scanning = false
    }
  }

  async function list(filter?: { project: string }): Promise<ResearchWorkerEntry[]> {
    const projects = filter ? [{ project: filter.project }] : await deps.listProjects()
    const entries: ResearchWorkerEntry[] = []
    for (const { project } of projects) {
      await rows.refresh(project).catch(() => undefined)
      entries.push(...(await readResearchWorkerLedger(project)).map(workerEntryOf))
    }
    return entries.toSorted((a, b) => b.startedAt.localeCompare(a.startedAt))
  }

  /** The person's start: one worker per ask, or one per reviewer for the rebuttal's. */
  async function startPerson(input: {
    project: HostResearchProject
    target: WorkerTarget
    expectedHash: string | undefined
  }): Promise<ResearchWorkerEntry[]> {
    if (!RESEARCH_PERSON_WORKER_KINDS.some((kind) => kind === input.target.kind)) {
      throw new ResearchRemoteRefusal('This kind of worker is not started by a person.')
    }
    const root = await deps.rootFor(input.project)
    const specs = await buildWorkerSpecs(root, input.target, input.expectedHash, deps.targets)
    const existing = await readResearchWorkerLedger(input.project.project)
    const entries: ResearchWorkerEntry[] = []
    for (const spec of specs) {
      // Why return the live one: a second tap on Start must not start a second chat.
      const running = existing.find(
        (row) =>
          row.subject === spec.subject && (row.state === 'starting' || row.state === 'working')
      )
      if (running) {
        entries.push(workerEntryOf(running))
        continue
      }
      entries.push(await startSpec(input.project, spec))
    }
    return entries
  }

  async function startSpec(
    project: HostResearchProject,
    spec: WorkerSpec
  ): Promise<ResearchWorkerEntry> {
    const row = rows.make({
      kind: spec.kind,
      label: spec.label,
      startedBy: 'person',
      worktreeId: project.worktreeId,
      subject: spec.subject
    })
    await rows.add(project.project, row)
    const launched = await launchHostWorkerWithFallback(deps.launcher, spec.provider, {
      project: project.project,
      origin: `research-worker:${spec.kind}`,
      category: spec.category,
      prompt: spec.prompt,
      skill: spec.skill
    })
    await rows.settle(project.project, row.id, launched)
    let detail: string | null = null
    if (launched.ok && spec.after) {
      try {
        await spec.after(launched.sessionId)
      } catch (error) {
        detail = `Started, but ${error instanceof Error ? error.message : String(error)}`.slice(
          0,
          280
        )
        await rows.change(project.project, row.id, (current) => ({ ...current, detail }))
      }
    }
    const saved = (await readResearchWorkerLedger(project.project)).find(
      (candidate) => candidate.id === row.id
    )
    return saved ? workerEntryOf(saved) : workerEntryOf(row)
  }

  // -------------------------------------------------------------------------------------------

  function start(): void {
    if (timer) {
      return
    }
    timer = setInterval(() => void scan(), ART_DIRECTOR_SCAN_MS)
    timer.unref?.()
    const organize = createResearchRunOrganizer({ organize: deps.organize })
    stopOrganize = onResearchRunEnd((event) => void organize(event))
    void scan()
  }

  function stop(): void {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    stopOrganize?.()
    stopOrganize = null
  }

  return {
    start,
    stop,
    scan,
    list,
    startPerson,
    /** True while a worker this service started is starting or working. */
    keepsHostBusy: rows.busy
  }
}

export type ResearchWorkerService = ReturnType<typeof createResearchWorkerService>
