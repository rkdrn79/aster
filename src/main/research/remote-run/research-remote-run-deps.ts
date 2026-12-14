import type { ResearchComputeSample } from '../../../shared/research/research-compute-probe'
import type {
  ResearchPlacementServer,
  ResearchRemoteRunRequest
} from '../../../shared/research/research-remote-run'
import type { ResearchHostOps } from './research-host-ops'

/** A server the desktop can reach: its SSH target. */
export type ResearchRemoteTarget = { id: string; label: string; configHost?: string }

/** The harness as a folder of files, hashed by content so a server installs each version once. */
export type ResearchRemoteHarness = {
  hash: string
  /** A `.tgz` of the harness folder, without its tests. */
  archive(): Promise<Buffer>
}

export type ResearchRemoteSlurmSubmission = {
  targetId: string
  workDirectory: string
  script: string
  jobName: string
  gpus: number
  timeLimit: string
  partition?: string
  cpus?: number
  memory?: string
  /** sbatch's stdout and stderr file. */
  outputPath: string
  runName: string
  projectName: string
}

export type ResearchRemoteSlurmResult =
  | { ok: true; jobId: string; held: boolean; message: string }
  | { ok: false; message: string }

/** Everything a plan or a launch asks of the outside world, so tests can answer for it. */
export type ResearchRemoteRunDeps = {
  now(): Date
  /** The host the project lives on: this computer, or the SSH target an agent's orcad runs on. */
  home: { ops: ResearchHostOps; targetId: string | null; label: string }
  listTargets(): ResearchRemoteTarget[]
  findTarget(name: string): ResearchRemoteTarget | undefined
  opsFor(targetId: string, label: string): ResearchHostOps
  sample(targetId: string): Promise<ResearchComputeSample>
  budget(targetId: string): Promise<ResearchPlacementServer['budget']>
  /** SLURM's estimate of when this request would start, in seconds from now; null when unknown. */
  estimateWait(
    targetId: string,
    request: Pick<ResearchRemoteRunRequest, 'gpus' | 'timeLimit' | 'partition'>,
    workDirectory: string
  ): Promise<number | null>
  slurmSubmit(submission: ResearchRemoteSlurmSubmission): Promise<ResearchRemoteSlurmResult>
  harness(): Promise<ResearchRemoteHarness>
}

/** A refusal the person or agent should read as written; never a crash. */
export class ResearchRemoteRefusal extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ResearchRemoteRefusal'
  }
}
