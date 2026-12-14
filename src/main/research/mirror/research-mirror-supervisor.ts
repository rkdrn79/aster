import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runProcess, spawnProcess } from '@orca/process-host'
import { z } from 'zod'
import { getAppEnvironment } from '../../../shared/app-environment'
import { writeDurableSecureJsonFile } from '../../../shared/secure-file'

/**
 * The Runs a target server started for its mirrors. A detached one runs in its own session, so
 * it outlives this runtime; its pid and launch script are kept here, and the script itself
 * writes the exit code beside it, so a runtime that restarts still knows what became of it.
 */
export const RESEARCH_MIRROR_RUNS_FILE = 'research-mirror-runs.json'
const KEEP_ENDED_MS = 14 * 24 * 60 * 60 * 1000

const text = z.string().min(1).max(4096)
export const researchMirrorTargetRunSchema = z
  .object({
    mirrorId: text,
    runId: text,
    experiment: text,
    runDirectory: text,
    projectRoot: text,
    script: text,
    launcher: z.enum(['slurm', 'detached']),
    pid: z.number().int().positive().nullable(),
    jobId: text.nullable(),
    startedAt: text,
    exitCode: z.number().int().nullable(),
    endedAt: text.nullable()
  })
  .strict()
export type ResearchMirrorTargetRun = z.infer<typeof researchMirrorTargetRunSchema>

const documentSchema = z
  .object({ schemaVersion: z.literal(1), runs: z.array(researchMirrorTargetRunSchema).max(2000) })
  .strict()

export type ResearchMirrorTargetRuns = {
  find(mirrorId: string, runId: string): Promise<ResearchMirrorTargetRun | null>
  put(run: ResearchMirrorTargetRun): Promise<void>
  update(
    mirrorId: string,
    runId: string,
    change: (run: ResearchMirrorTargetRun) => ResearchMirrorTargetRun
  ): Promise<void>
}

export function createResearchMirrorTargetRuns(
  path: () => string = () =>
    join(getAppEnvironment().getPath('userData'), RESEARCH_MIRROR_RUNS_FILE),
  now: () => number = Date.now
): ResearchMirrorTargetRuns {
  let queue: Promise<unknown> = Promise.resolve()
  const read = async (): Promise<ResearchMirrorTargetRun[]> => {
    try {
      return documentSchema.parse(JSON.parse(await readFile(path(), 'utf8'))).runs
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        return []
      }
      throw error
    }
  }
  const write = (change: (runs: ResearchMirrorTargetRun[]) => ResearchMirrorTargetRun[]) => {
    const work = queue.then(async () => {
      const cutoff = now() - KEEP_ENDED_MS
      const next = change(await read()).filter(
        (run) => run.endedAt === null || Date.parse(run.endedAt) > cutoff
      )
      writeDurableSecureJsonFile(path(), { schemaVersion: 1, runs: next })
    })
    queue = work.catch(() => undefined)
    return work
  }
  const same = (run: ResearchMirrorTargetRun, mirrorId: string, runId: string) =>
    run.mirrorId === mirrorId && run.runId === runId
  return {
    find: async (mirrorId, runId) =>
      (await read()).find((run) => same(run, mirrorId, runId)) ?? null,
    put: (run) =>
      write((runs) => [...runs.filter((item) => !same(item, run.mirrorId, run.runId)), run]),
    update: (mirrorId, runId, change) =>
      write((runs) => runs.map((run) => (same(run, mirrorId, runId) ? change(run) : run)))
  }
}

/** Starting, checking and stopping a detached Run's process group. */
export type ResearchMirrorProcesses = {
  /** Starts `bash <script>` in its own session with its output in `log`; resolves its pid. */
  start(input: {
    script: string
    cwd: string
    log: string
    onExit(code: number | null): void
  }): Promise<number>
  /** True when `pid` is alive and is still this script (a reused pid is not). */
  isRunning(pid: number, script: string): Promise<boolean>
  /** Signals the whole group, so the harness records the Run as cancelled. */
  stop(pid: number): boolean
}

export function createResearchMirrorProcesses(): ResearchMirrorProcesses {
  return {
    start: async ({ script, cwd, log, onExit }) => {
      const handle = await open(log, 'a')
      try {
        const child = spawnProcess({
          program: 'bash',
          args: [script],
          cwd,
          detached: true,
          stdio: ['ignore', handle.fd, handle.fd]
        })
        const pid = await new Promise<number>((resolve, reject) => {
          child.once('spawn', () => resolve(child.pid ?? 0))
          child.once('error', reject)
        })
        child.once('exit', (code) => onExit(code))
        // Why unref: the Run must not keep this runtime alive, nor die when it restarts.
        child.unref()
        return pid
      } finally {
        await handle.close()
      }
    },
    isRunning: async (pid, script) => {
      try {
        process.kill(pid, 0)
      } catch {
        return false
      }
      const result = await runProcess({
        program: 'ps',
        args: ['-o', 'args=', '-p', String(pid)],
        timeoutMs: 10_000
      }).catch(() => null)
      return result !== null && result.code === 0 && result.stdout.includes(script)
    },
    stop: (pid) => {
      try {
        process.kill(-pid, 'SIGTERM')
        return true
      } catch {
        return false
      }
    }
  }
}
