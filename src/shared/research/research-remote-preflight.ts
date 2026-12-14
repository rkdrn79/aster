import { quotePosixShell } from '../shell-argument-quoting'
import { researchHostActivationLines, type ResearchHostEnv } from './research-remote-hosts'
import {
  REMOTE_RUN_MIN_FREE_KIB,
  type ResearchRemoteCheck,
  type ResearchRemoteDataCheck
} from './research-remote-run'

/**
 * The check Aster makes on the target before it sends a Run there: can the environment be
 * activated, is there a Node and git for the harness, does `import torch` work, are the GPUs
 * visible, is there disk, and are the project's datasets where the host map says. It reads and
 * creates nothing but the base folder.
 */
const M = '@@aster-preflight:'

export function buildRemotePreflightScript(input: {
  base: string
  env: ResearchHostEnv
  /** Needs torch and (off SLURM) visible GPUs; false for a CPU-only Run. */
  needsGpu: boolean
  datasets: readonly { id: string; path: string }[]
}): string {
  const activation = researchHostActivationLines(input.env)
  const python = `$(command -v python3 || command -v python)`
  return [
    `printf '${M}start\\n'`,
    // Why a subshell-free group: activation must change this shell's PATH for the later checks.
    ...(activation.length
      ? [`{ ${activation.join('; ')}; } >/dev/null 2>&1; printf '${M}env\\t%s\\n' "$?"`]
      : [`printf '${M}env\\t0\\n'`]),
    `printf '${M}node\\t%s\\n' "$(node --version 2>/dev/null | head -n 1)"`,
    `printf '${M}git\\t%s\\n' "$(git --version 2>/dev/null | head -n 1)"`,
    `mkdir -p ${quotePosixShell(input.base)} 2>/dev/null; if [ -w ${quotePosixShell(input.base)} ]; then printf '${M}base\\twritable\\n'; else printf '${M}base\\tnot-writable\\n'; fi`,
    `printf '${M}disk\\t%s\\n' "$(df -Pk ${quotePosixShell(input.base)} 2>/dev/null | tail -n 1 | awk '{print $4}')"`,
    ...(input.needsGpu
      ? [
          `printf '${M}torch\\t%s\\n' "$(${python} -c 'import torch; print(torch.__version__ + " " + str(torch.cuda.device_count()))' 2>&1 | tail -n 1 | tr '\\t' ' ')"`,
          `printf '${M}smi\\t%s\\n' "$(nvidia-smi -L 2>/dev/null | wc -l | tr -d ' ')"`
        ]
      : []),
    ...input.datasets.map(
      (dataset) =>
        `if [ -e ${quotePosixShell(dataset.path)} ]; then printf '${M}data\\t%s\\tyes\\n' ${quotePosixShell(dataset.id)}; else printf '${M}data\\t%s\\tno\\n' ${quotePosixShell(dataset.id)}; fi`
    ),
    `printf '${M}end\\n'`
  ].join('\n')
}

/** The script, run in the host's login shell. */
export function buildRemotePreflightCommand(
  input: Parameters<typeof buildRemotePreflightScript>[0]
): string {
  return loginShellCommand(buildRemotePreflightScript(input))
}

/**
 * Runs a script in the host's login bash, where `module` and `conda` are set up the way the
 * person's own terminal has them; a host with no bash gets plain sh.
 */
export function loginShellCommand(script: string): string {
  const quoted = quotePosixShell(script)
  return `if command -v bash >/dev/null 2>&1; then bash -lc ${quoted}; else sh -c ${quoted}; fi`
}

export type ResearchRemotePreflightRead = {
  complete: boolean
  envOk: boolean
  node: string | null
  git: string | null
  baseWritable: boolean
  freeKiB: number | null
  /** The last line `import torch` printed: `2.3.0 4` (version and CUDA devices), or its error. */
  torch: string | null
  /** GPUs `nvidia-smi -L` lists on this host; null when it was not asked. */
  smiGpus: number | null
  data: Map<string, boolean>
}

export function parseRemotePreflightOutput(stdout: string): ResearchRemotePreflightRead {
  const read: ResearchRemotePreflightRead = {
    complete: false,
    envOk: false,
    node: null,
    git: null,
    baseWritable: false,
    freeKiB: null,
    torch: null,
    smiGpus: null,
    data: new Map()
  }
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.startsWith(M)) {
      continue
    }
    const [key, ...rest] = line.slice(M.length).split('\t')
    const value = rest[0]?.trim() ?? ''
    switch (key) {
      case 'end':
        read.complete = true
        break
      case 'env':
        read.envOk = value === '0'
        break
      case 'node':
        read.node = value || null
        break
      case 'git':
        read.git = value || null
        break
      case 'base':
        read.baseWritable = value === 'writable'
        break
      case 'disk':
        read.freeKiB = /^\d+$/.test(value) ? Number(value) : null
        break
      case 'torch':
        read.torch = value || null
        break
      case 'smi':
        read.smiGpus = /^\d+$/.test(value) ? Number(value) : null
        break
      case 'data':
        read.data.set(rest[0] ?? '', rest[1]?.trim() === 'yes')
        break
    }
  }
  return read
}

function gibibytes(kib: number): string {
  return `${(kib / 1024 / 1024).toFixed(1)} GiB`
}

/** The torch line as `{ version, devices }`, or null when it is an error message. */
function torchFacts(line: string | null): { version: string; devices: number } | null {
  const match = /^(\d+\.\d+[\w.+-]*) (\d+)$/.exec(line ?? '')
  return match ? { version: match[1], devices: Number(match[2]) } : null
}

/**
 * What the read means for this Run: one line per check, and a refusal sentence for each that
 * blocks it. On SLURM the GPUs are on compute nodes, so a login node that shows none is fine.
 */
export function judgeRemotePreflight(
  read: ResearchRemotePreflightRead,
  input: {
    server: string
    gpus: number
    slurm: boolean
    envLabel: string | null
    datasets: readonly { id: string; path: string }[]
    base: string
    /** Where the person fixes env, base and dataset paths: hosts.json, or a mirror's registration. */
    where?: string
  }
): { checks: ResearchRemoteCheck[]; data: ResearchRemoteDataCheck[]; refusals: string[] } {
  const where = input.where ?? 'hosts.json'
  const checks: ResearchRemoteCheck[] = []
  const refusals: string[] = []
  const add = (check: ResearchRemoteCheck, refusal?: string): void => {
    checks.push(check)
    if (!check.ok && refusal) {
      refusals.push(refusal)
    }
  }
  if (!read.complete) {
    return {
      checks,
      data: [],
      refusals: [`${input.server} did not answer the check in full. Try again in a moment.`]
    }
  }
  add(
    {
      id: 'environment',
      ok: read.envOk,
      detail: read.envOk
        ? (input.envLabel ?? 'no environment to activate')
        : `could not activate ${input.envLabel ?? 'the environment'}`
    },
    `The environment (${input.envLabel ?? 'none'}) cannot be activated on ${input.server}. Check env in ${where}.`
  )
  add(
    { id: 'node', ok: Boolean(read.node), detail: read.node ?? 'node is not installed' },
    `Node.js is not installed on ${input.server}; the harness that records the Run needs it.`
  )
  add(
    { id: 'git', ok: Boolean(read.git), detail: read.git ?? 'git is not installed' },
    `git is not installed on ${input.server}; the code is carried over as a git bundle.`
  )
  add(
    {
      id: 'base',
      ok: read.baseWritable,
      detail: read.baseWritable ? input.base : `${input.base} is not writable`
    },
    `${input.base} on ${input.server} is not a folder Aster can write to. Fix base in ${where}.`
  )
  const diskOk = read.freeKiB === null || read.freeKiB >= REMOTE_RUN_MIN_FREE_KIB
  add(
    {
      id: 'disk',
      ok: diskOk,
      detail: read.freeKiB === null ? 'free disk unknown' : `${gibibytes(read.freeKiB)} free`
    },
    `${input.server} has only ${gibibytes(read.freeKiB ?? 0)} free in ${input.base}; at least ${gibibytes(REMOTE_RUN_MIN_FREE_KIB)} is needed.`
  )
  if (input.gpus > 0) {
    const torch = torchFacts(read.torch)
    add(
      {
        id: 'torch',
        ok: torch !== null,
        detail: torch ? `torch ${torch.version}` : (read.torch ?? 'import torch printed nothing')
      },
      `import torch fails on ${input.server} in ${input.envLabel ?? 'its default environment'}: ${read.torch ?? 'no output'}.`
    )
    const visible = Math.max(torch?.devices ?? 0, read.smiGpus ?? 0)
    // Why SLURM is exempt: the GPUs belong to the compute nodes the job lands on, not the login node.
    const gpusOk = input.slurm || visible >= input.gpus
    add(
      {
        id: 'gpus',
        ok: gpusOk,
        detail: input.slurm
          ? 'allocated by SLURM when the job starts'
          : `${visible} visible, ${input.gpus} wanted`
      },
      `${input.server} shows ${visible} GPU${visible === 1 ? '' : 's'} and this Run wants ${input.gpus}.`
    )
  }
  const data: ResearchRemoteDataCheck[] = input.datasets.map((dataset) => ({
    id: dataset.id,
    path: dataset.path,
    present: read.data.get(dataset.id) === true
  }))
  const missing = data.filter((dataset) => !dataset.present)
  if (input.datasets.length > 0) {
    add(
      {
        id: 'data',
        ok: missing.length === 0,
        detail:
          missing.length === 0
            ? `${data.map((dataset) => dataset.id).join(', ')} present`
            : `missing: ${missing.map((dataset) => `${dataset.id} (${dataset.path})`).join(', ')}`
      },
      `${missing.map((dataset) => `${dataset.id} is not at ${dataset.path}`).join('; ')} on ${input.server}. Aster never copies a dataset by itself: ask the person to put it there, or to point ${where} at where it already is.`
    )
  }
  return { checks, data, refusals }
}
