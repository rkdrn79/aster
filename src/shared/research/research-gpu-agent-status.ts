import type { ResearchGpuHeldJobListed } from './research-gpu-budget'
import type { ResearchGpuPriority } from './research-gpu-policy'
import type { ResearchPlacementServer } from './research-remote-run'

/** What `orca gpu status` reports per host: the user's budget and what Aster holds for it. */
export type ResearchGpuAgentServerStatus = {
  server: string
  targetId: string
  maxGpus: number
  usedGpus: number | null
  /** Budget room left now: max minus GPUs running or about to start. */
  /** Null when the queue could not be read; never imply an empty queue means full availability. */
  availableGpus: number | null
  autoRelease: boolean
  projects: {
    name: string
    usedGpus: number
    maxGpus: number | null
    priority: ResearchGpuPriority
  }[]
  heldJobs: ResearchGpuHeldJobListed[]
  lastRelease: { at: string; released: string[]; message: string | null } | null
  /**
   * `host` when this server's own orcad releases held jobs for this budget (with the desktop
   * closed too), so a desktop that reaches it does not. Absent from older servers and desktops.
   */
  releaseOwner?: 'host'
  error: string | null
}

/** `gpu status --all`: every SSH server the desktop knows, side by side. */
export type ResearchGpuAllServersStatus = {
  servers: ResearchPlacementServer[]
  note: string | null
}

export type ResearchGpuAgentStatus = {
  servers: ResearchGpuAgentServerStatus[]
  /** Set by `--all`; read through the desktop, so only present when one is connected. */
  all?: ResearchGpuAllServersStatus
  /** Where limits are set when none apply here; absent from older Aster. */
  note?: string | null
}
