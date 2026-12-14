import {
  RESEARCH_RECORD_ROOTS,
  researchRunPosixPaths,
  type ResearchRecordRoot
} from '../../../shared/research/research-run-reference'
import {
  parseResearchHostsFile,
  RESEARCH_HOSTS_FILE,
  type ResearchHostsRead
} from '../../../shared/research/research-remote-hosts'
import type { ResearchHostOps } from './research-host-ops'

/**
 * The home project, as the desktop reads and writes it: through the host it lives on, so the
 * same code serves a project on this computer and one on an SSH server.
 */

/** `.aster` once the project's catalog is there, else a pre-ADR-004 `research`. */
export async function homeRecordRoot(
  ops: ResearchHostOps,
  project: string
): Promise<ResearchRecordRoot> {
  const base = project.replace(/\/+$/, '')
  for (const root of RESEARCH_RECORD_ROOTS) {
    if ((await ops.size(`${base}/${root}/project.json`)) !== null) {
      return root
    }
  }
  return RESEARCH_RECORD_ROOTS[0]
}

export async function readHomeHostsFile(
  ops: ResearchHostOps,
  project: string,
  root: ResearchRecordRoot
): Promise<ResearchHostsRead> {
  const path = `${project.replace(/\/+$/, '')}/${root}/${RESEARCH_HOSTS_FILE}`
  return parseResearchHostsFile(
    await ops.readText(path, 256 * 1024),
    `${root}/${RESEARCH_HOSTS_FILE}`
  )
}

export type HomeRunFiles = {
  dir: string
  manifest: string
  metrics: string
  log: string
  digest: string
  summary: string
  media: string
}

/** The home Run's files. */
export function homeRunFiles(input: {
  project: string
  root: ResearchRecordRoot
  experiment: string
  runId: string
}): HomeRunFiles {
  const paths = researchRunPosixPaths(
    {
      experiment: input.experiment,
      runId: input.runId,
      targetId: null,
      projectPath: input.project
    },
    input.root
  )
  return {
    ...paths,
    digest: `${paths.dir}/digest.json`,
    summary: `${paths.dir}/summary.json`,
    media: `${paths.dir}/media.jsonl`
  }
}

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Read-modify-write of the home Run's run.json; a Run that is gone is an error, not a no-op. */
export async function updateHomeRunManifest(
  ops: ResearchHostOps,
  manifestPath: string,
  mutate: (manifest: Json) => Json
): Promise<Json> {
  const text = await ops.readText(manifestPath, 1024 * 1024)
  if (text === null) {
    throw new Error(`The Run's run.json is gone from ${ops.label}: ${manifestPath}`)
  }
  const parsed: unknown = JSON.parse(text)
  if (!isRecord(parsed)) {
    throw new Error(`${manifestPath} on ${ops.label} is not a Run record.`)
  }
  const next = mutate(parsed)
  await ops.writeText(manifestPath, `${JSON.stringify(next, null, 2)}\n`)
  return next
}

export function recordOf(value: unknown): Json {
  return isRecord(value) ? value : {}
}

/** What the proposals ledger says about one proposal: whether the person approved it. */
export type HomeProposalState = {
  found: boolean
  state: 'pending' | 'approved' | 'rejected' | 'launched'
  decidedBy: string | null
  placement: Json | null
}

/** Folds an Experiment's proposals.jsonl the way the harness does, for one proposal id. */
export async function readHomeProposalState(
  ops: ResearchHostOps,
  input: { project: string; root: ResearchRecordRoot; experiment: string; id: string }
): Promise<HomeProposalState> {
  const path = `${input.project.replace(/\/+$/, '')}/${input.root}/experiments/${input.experiment}/proposals.jsonl`
  const text = await ops.readText(path, 4 * 1024 * 1024)
  const state: HomeProposalState = {
    found: false,
    state: 'pending',
    decidedBy: null,
    placement: null
  }
  for (const line of (text ?? '').split('\n')) {
    if (!line.trim()) {
      continue
    }
    let entry: unknown
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    if (!isRecord(entry)) {
      continue
    }
    if (entry.type === 'proposal' && entry.id === input.id) {
      state.found = true
      state.placement = isRecord(entry.placement) ? entry.placement : null
    } else if (entry.target === input.id && state.found) {
      if (entry.type === 'decision' && state.state === 'pending') {
        state.state = entry.decision === 'approved' ? 'approved' : 'rejected'
        state.decidedBy = typeof entry.by === 'string' ? entry.by : null
      } else if (entry.type === 'launched' && state.state === 'approved') {
        state.state = 'launched'
      }
    }
  }
  return state
}
