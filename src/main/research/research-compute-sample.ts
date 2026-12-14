import {
  buildResearchComputeProbeCommand,
  type ResearchComputeSample,
  type ResearchComputeSampleParams
} from '../../shared/research/research-compute-probe'
import { parseResearchComputeProbeOutput } from '../../shared/research/research-compute-probe-output'
import { knownSshHostPlatform } from '../ssh/ssh-host-platform-memo'
import { runResearchComputeCommand, type ResearchComputeVia } from './research-compute-transport'
import { rememberResearchGpuProjectFolders } from './research-gpu-scheduler'

const COMPUTE_PROBE_TIMEOUT_MS = 25_000
const UNSUPPORTED_HOST_MESSAGE = 'Compute runs POSIX shell commands and needs a Linux host.'

export async function sampleResearchComputeHost({
  targetId,
  workspacePaths,
  projectFolders,
  dial = false
}: ResearchComputeSampleParams): Promise<ResearchComputeSample> {
  const base: ResearchComputeSample = {
    targetId,
    capturedAt: new Date().toISOString(),
    status: 'ok',
    via: null,
    message: null,
    remoteUser: null,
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
    resolvedWorkspacePaths: {}
  }
  if (knownSshHostPlatform(targetId)?.os === 'win32') {
    return { ...base, status: 'unsupported-host', message: UNSUPPORTED_HOST_MESSAGE }
  }
  const result = await runResearchComputeCommand(
    targetId,
    dial,
    buildResearchComputeProbeCommand(workspacePaths),
    COMPUTE_PROBE_TIMEOUT_MS
  )
  if (result.status === 'not-connected') {
    return { ...base, status: 'not-connected' }
  }
  if (result.status !== 'ok') {
    return { ...base, via: sampleVia(result.via), status: 'error', message: result.message }
  }
  const parsed = parseResearchComputeProbeOutput(result.stdout)
  if (projectFolders) {
    rememberResearchGpuProjectFolders(targetId, {
      folders: projectFolders,
      resolvedPaths: parsed.resolvedWorkspacePaths
    })
  }
  return { ...base, via: sampleVia(result.via), ...parsed }
}

/** The desktop samples hosts over SSH; `local` only happens inside orcad. */
function sampleVia(via: ResearchComputeVia): ResearchComputeSample['via'] {
  return via === 'local' ? null : via
}
