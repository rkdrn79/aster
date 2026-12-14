import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ResearchComputeSample } from '../../../shared/research/research-compute-probe'
import type { ResearchRemoteRunRequest } from '../../../shared/research/research-remote-run'
import { createLocalHostOps, type ResearchHostOps } from './research-host-ops'
import type { ResearchRemoteRunDeps, ResearchRemoteTarget } from './research-remote-run-deps'

/** Folders on this computer standing in for hosts: a home project and the servers it can reach. */
export function makeWorld(): {
  root: string
  project: string
  serverBase: (name: string) => string
} {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'aster-world-')))
  const project = join(root, 'home', 'paper')
  mkdirSync(project, { recursive: true })
  return {
    root,
    project,
    serverBase: (name) => {
      const base = join(root, name, 'scratch')
      mkdirSync(base, { recursive: true })
      return base
    }
  }
}

export function hostsFile(servers: Record<string, unknown>): string {
  return `${JSON.stringify({ schema: 'aster_hosts/v1', servers })}\n`
}

export function writeHosts(project: string, servers: Record<string, unknown>): void {
  mkdirSync(join(project, '.aster'), { recursive: true })
  writeFileSync(join(project, '.aster', 'hosts.json'), hostsFile(servers))
}

export function git(directory: string, ...args: string[]): string {
  return execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8' }).trim()
}

export function sample(overrides: Partial<ResearchComputeSample> = {}): ResearchComputeSample {
  return {
    targetId: 't',
    capturedAt: '2026-12-14T10:00:00.000Z',
    status: 'ok',
    via: 'system-ssh',
    message: null,
    remoteUser: 'me',
    gpu: { status: 'missing', message: null, devices: [], processes: [] },
    slurm: {
      status: 'missing',
      message: null,
      version: null,
      jobs: [],
      queue: [],
      queueTruncated: false,
      nodes: []
    },
    resolvedWorkspacePaths: {},
    ...overrides
  }
}

/** A box with `total` GPUs of which `busy` are in use, and no SLURM. */
export function gpuBox(total: number, busy: number): ResearchComputeSample {
  return sample({
    gpu: {
      status: 'ok',
      message: null,
      devices: Array.from({ length: total }, (_, index) => ({
        index,
        uuid: `GPU-${index}`,
        name: 'A100',
        memoryUsedMiB: index < busy ? 40_000 : 0,
        memoryTotalMiB: 81_920,
        utilizationPercent: index < busy ? 95 : 0,
        temperatureC: 40
      })),
      processes: []
    }
  })
}

/** A SLURM cluster with `total` GPUs on one node, `used` taken, and `pending` jobs waiting. */
export function slurmCluster(total: number, used: number, pending = 0): ResearchComputeSample {
  return sample({
    slurm: {
      status: 'ok',
      message: null,
      version: '23.11',
      jobs: [],
      queue: Array.from({ length: pending }, () => ({
        user: 'x',
        state: 'PD',
        partition: 'gpu',
        gpuCount: 2
      })),
      queueTruncated: false,
      nodes: [
        {
          name: 'n1',
          partition: 'gpu',
          state: 'mixed',
          gpuTypes: ['a100'],
          gpuTotal: total,
          gpuUsed: used
        }
      ]
    }
  })
}

type PreflightScenario = Partial<{
  env: boolean
  node: string
  git: string
  writable: boolean
  freeKiB: number
  torch: string
  smi: number
  data: Record<string, boolean>
}>

/** What the preflight script prints on a host like the scenario. */
export function preflightOutput(scenario: PreflightScenario = {}): string {
  const m = '@@aster-preflight:'
  const lines = [
    `${m}start`,
    `${m}env\t${scenario.env === false ? 1 : 0}`,
    `${m}node\t${scenario.node ?? 'v22.4.0'}`,
    `${m}git\t${scenario.git ?? 'git version 2.45.0'}`,
    `${m}base\t${scenario.writable === false ? 'not-writable' : 'writable'}`,
    `${m}disk\t${scenario.freeKiB ?? 500 * 1024 * 1024}`,
    `${m}torch\t${scenario.torch ?? '2.3.1 4'}`,
    `${m}smi\t${scenario.smi ?? 4}`,
    ...Object.entries(scenario.data ?? {}).map(
      ([id, present]) => `${m}data\t${id}\t${present ? 'yes' : 'no'}`
    ),
    `${m}end`
  ]
  return `${lines.join('\n')}\n`
}

/** The local ops, but a command the fake host answers is answered instead of run. */
export function withAnswers(
  ops: ResearchHostOps,
  answer: (command: string) => string | { fail: string } | undefined,
  log: string[] = []
): ResearchHostOps {
  return {
    ...ops,
    exec: async (command, timeoutMs, stdin) => {
      log.push(command)
      const answered = answer(command)
      if (answered === undefined) {
        return ops.exec(command, timeoutMs, stdin)
      }
      return typeof answered === 'string'
        ? { ok: true, stdout: answered }
        : { ok: false, message: answered.fail, output: null }
    }
  }
}

export const request: ResearchRemoteRunRequest = {
  server: 'Beta',
  project: '/home/me/paper',
  experiment: 'lora',
  name: 'seed 1',
  runId: 'run-1',
  argv: ['python', 'train.py'],
  cwd: '',
  gpus: 1,
  timeLimit: '1:00:00',
  data: [],
  commit: 'abcdef1234',
  dirty: false,
  repoRoot: '/home/me/paper',
  projectSubdir: '',
  execArgs: []
}

export type FakeServer = {
  target: ResearchRemoteTarget
  sample: ResearchComputeSample | Error
  ops: ResearchHostOps
  wait?: number | null
  budget?: ReturnType<ResearchRemoteRunDeps['budget']> extends Promise<infer B> ? B : never
}

/** Deps over folders: the home host and each server are local ops, answering the commands a real host would. */
export function fakeDeps(input: {
  homeOps?: ResearchHostOps
  homeTargetId?: string | null
  homeLabel?: string
  servers: FakeServer[]
  waits?: string[]
  now?: Date
  harness?: ResearchRemoteRunDeps['harness']
  slurmSubmit?: ResearchRemoteRunDeps['slurmSubmit']
}): ResearchRemoteRunDeps {
  const byId = new Map(input.servers.map((server) => [server.target.id, server]))
  return {
    now: () => input.now ?? new Date('2026-12-14T10:00:00.000Z'),
    home: {
      ops: input.homeOps ?? createLocalHostOps(),
      targetId: input.homeTargetId ?? null,
      label: input.homeLabel ?? 'this computer'
    },
    listTargets: () => input.servers.map((server) => server.target),
    findTarget: (name) =>
      input.servers
        .map((server) => server.target)
        .find(
          (target) =>
            target.id === name ||
            target.label.toLowerCase() === name.toLowerCase() ||
            target.configHost?.toLowerCase() === name.toLowerCase()
        ),
    opsFor: (targetId) => {
      const server = byId.get(targetId)
      if (!server) {
        throw new Error(`no fake server ${targetId}`)
      }
      return server.ops
    },
    sample: async (targetId) => {
      const found = byId.get(targetId)?.sample
      if (found instanceof Error) {
        throw found
      }
      return found ?? sample({ status: 'not-connected' })
    },
    budget: async (targetId) => byId.get(targetId)?.budget ?? null,
    estimateWait: async (targetId) => {
      input.waits?.push(targetId)
      return byId.get(targetId)?.wait ?? null
    },
    slurmSubmit:
      input.slurmSubmit ??
      (async () => {
        throw new Error('no SLURM in this fake')
      }),
    harness:
      input.harness ??
      (async () => {
        throw new Error('no harness in this fake')
      })
  }
}
