import path from 'node:path'
import { ipcMain } from 'electron'
import { researchComputeLinksDocumentSchema } from '../../shared/research/research-compute-links'
import { researchComputeSampleParamsSchema } from '../../shared/research/research-compute-probe'
import { researchGpuPolicySchema } from '../../shared/research/research-gpu-policy'
import { researchProjectTransferRequestSchema } from '../../shared/research/research-project-transfer'
import {
  buildSlurmCancelCommand,
  parseSlurmCancelOutput,
  researchSlurmCancelParamsSchema,
  researchSlurmSubmitParamsSchema,
  type ResearchSlurmActionResult,
  type ResearchSlurmCancelParams
} from '../../shared/research/research-slurm-actions'
import {
  buildSlurmJobLogCommand,
  parseSlurmJobLogOutput,
  researchSlurmJobLogParamsSchema,
  type ResearchSlurmJobLogParams,
  type ResearchSlurmJobLogResult
} from '../../shared/research/research-slurm-job-log'
import { knownSshHostPlatform } from '../ssh/ssh-host-platform-memo'
import { mainProcessState } from '../startup/main-process-state'
import {
  readResearchComputeLinks,
  saveResearchComputeLinks
} from './research-compute-links-repository'
import { runResearchComputeCommand } from './research-compute-transport'
import { sampleResearchComputeHost } from './research-compute-sample'
import { readResearchGpuPolicy, saveResearchGpuPolicy } from './research-gpu-policy-repository'
import { pushChangedResearchGpuPolicies } from './research-gpu-policy-push'
import { createResearchGpuHostReleaseCheck } from './research-gpu-host-release-owner'
import {
  dispatchAllHeldResearchGpuJobs,
  releaseAllHeldResearchGpuJobs,
  setResearchGpuHostReleaseCheck,
  startResearchGpuDispatcher,
  submitResearchSlurmJobWithBudget
} from './research-gpu-scheduler'
import {
  previewResearchProjectTransfer,
  transferResearchProject
} from './research-project-transfer'
import { registerResearchRunWatchIpcHandlers } from './research-run-watch-ipc'
import { researchRunHostQuerySchema } from '../../shared/research/research-run-host'
import { authorizedResearchRunHostQuery } from './research-run-host-ipc'
import { observeResearchRunHosts } from './research-run-host'
import { startResearchRunWatchService } from './research-run-watch-service'
import { startResearchGraphService } from './graph/research-graph-service'
import { startResearchRunEndService } from './workers/research-run-end-host'
import { startResearchWorkerService } from './workers/research-worker-host'
import { researchHarnessDirectory } from './research-harness-ipc'
import {
  setResearchRemoteHarnessDirectory,
  startResearchRemoteRunSync
} from './remote-run/research-remote-run-service'
import { installAgentHookNoticeDelivery } from '../agent-hooks/agent-hook-notice-delivery'
import { translateMain } from '../i18n/main-i18n'
import { researchAttention } from './attention/research-attention'

const SLURM_ACTION_TIMEOUT_MS = 30_000
const UNSUPPORTED_HOST_MESSAGE = 'Compute runs POSIX shell commands and needs a Linux host.'

async function runSlurmAction(
  targetId: string,
  dial: boolean,
  command: string,
  parse: (output: string) => ResearchSlurmActionResult
): Promise<ResearchSlurmActionResult> {
  const failed = (message: string): ResearchSlurmActionResult => ({
    ok: false,
    jobId: null,
    estimate: null,
    held: false,
    message
  })
  if (knownSshHostPlatform(targetId)?.os === 'win32') {
    return failed(UNSUPPORTED_HOST_MESSAGE)
  }
  const result = await runResearchComputeCommand(targetId, dial, command, SLURM_ACTION_TIMEOUT_MS)
  if (result.status === 'not-connected') {
    return failed('This host is not connected. Connect it or choose Read over ssh first.')
  }
  return result.status === 'ok' ? parse(result.stdout) : failed(result.message)
}

export function cancelResearchSlurmJob({
  targetId,
  jobId,
  dial = false
}: ResearchSlurmCancelParams): Promise<ResearchSlurmActionResult> {
  return runSlurmAction(targetId, dial, buildSlurmCancelCommand(jobId), parseSlurmCancelOutput)
}

/** Where the host says a job writes its output; reads only, and runs nothing of the job's. */
export async function readResearchSlurmJobLog({
  targetId,
  jobId,
  dial = false
}: ResearchSlurmJobLogParams): Promise<ResearchSlurmJobLogResult> {
  if (knownSshHostPlatform(targetId)?.os === 'win32') {
    return { ok: false, message: UNSUPPORTED_HOST_MESSAGE }
  }
  const result = await runResearchComputeCommand(
    targetId,
    dial,
    buildSlurmJobLogCommand(jobId),
    SLURM_ACTION_TIMEOUT_MS
  )
  if (result.status === 'not-connected') {
    return {
      ok: false,
      message: 'This host is not connected. Connect it or choose Read over ssh first.'
    }
  }
  return result.status === 'ok'
    ? parseSlurmJobLogOutput(result.stdout)
    : { ok: false, message: result.message }
}

export function registerResearchComputeIpcHandlers(): void {
  ipcMain.handle('researchCompute:sample', (_event, input: unknown) =>
    sampleResearchComputeHost(researchComputeSampleParamsSchema.parse(input))
  )
  ipcMain.handle('researchCompute:cancelJob', (_event, input: unknown) =>
    cancelResearchSlurmJob(researchSlurmCancelParamsSchema.parse(input))
  )
  ipcMain.handle('researchCompute:jobLog', (_event, input: unknown) =>
    readResearchSlurmJobLog(researchSlurmJobLogParamsSchema.parse(input))
  )
  ipcMain.handle('researchCompute:submitJob', (_event, input: unknown) =>
    submitResearchSlurmJobWithBudget(researchSlurmSubmitParamsSchema.parse(input))
  )
  ipcMain.handle('researchCompute:readLinks', () => readResearchComputeLinks())
  ipcMain.handle('researchCompute:saveLinks', (_event, input: unknown) =>
    saveResearchComputeLinks(researchComputeLinksDocumentSchema.parse(input))
  )
  ipcMain.handle('researchCompute:previewTransfer', (_event, input: unknown) =>
    previewResearchProjectTransfer(researchProjectTransferRequestSchema.parse(input))
  )
  ipcMain.handle('researchCompute:transferProject', (_event, input: unknown) =>
    transferResearchProject(researchProjectTransferRequestSchema.parse(input))
  )
  ipcMain.handle('researchCompute:readGpuPolicy', () => readResearchGpuPolicy())
  ipcMain.handle('researchCompute:saveGpuPolicy', async (_event, input: unknown) => {
    const previous = await readResearchGpuPolicy().catch(() => null)
    const saved = await saveResearchGpuPolicy(researchGpuPolicySchema.parse(input))
    for (const host of previous?.hosts ?? []) {
      if (!saved.hosts.some((entry) => entry.targetId === host.targetId)) {
        void releaseAllHeldResearchGpuJobs(host.targetId)
      }
    }
    // A raised limit can free room for held jobs right away.
    void dispatchAllHeldResearchGpuJobs()
    // Agents on those servers ask their own orcad, which holds a copy of its host's limits.
    pushChangedResearchGpuPolicies(previous, saved)
    return saved
  })
  ipcMain.handle('researchCompute:observeRunHosts', async (_event, input: unknown) =>
    observeResearchRunHosts(
      await authorizedResearchRunHostQuery(researchRunHostQuerySchema.parse(input))
    )
  )
  // A server's own orcad releases its held jobs with this computer closed; skip that host here.
  setResearchGpuHostReleaseCheck(createResearchGpuHostReleaseCheck())
  startResearchGpuDispatcher()
  // Runs sent to other servers: the harness they ship, and the copy-back of what they produce.
  setResearchRemoteHarnessDirectory(researchHarnessDirectory)
  startResearchRemoteRunSync()
  registerResearchRunWatchIpcHandlers()
  startResearchRunWatchService(() => mainProcessState.runtime, {
    getWakeMode: () => mainProcessState.store?.getSettings().researchWatchWakeMode
  })
  startResearchGraphService({
    getRuntime: () => mainProcessState.runtime,
    getWakeMode: () => mainProcessState.store?.getSettings().researchWatchWakeMode,
    getUserChains: () => mainProcessState.store?.getSettings().researchModelChains,
    harnessCli: () => path.join(researchHarnessDirectory(), 'cli.mjs')
  })
  // Aster's own workers for this computer's projects (the art director an agent asks for, what a
  // person starts), and the Run-end events every subscriber reads; a server's orcad runs its own.
  startResearchWorkerService({
    getRuntime: () => mainProcessState.runtime,
    getUserChains: () => mainProcessState.store?.getSettings().researchModelChains,
    harnessCli: () => path.join(researchHarnessDirectory(), 'cli.mjs')
  })
  startResearchRunEndService(() => mainProcessState.runtime)
  installAgentHookNoticeDelivery(() => mainProcessState.runtime, translateMain)
  // Kept from now on: escalations raised on this computer wait in its projects' inbox.
  researchAttention()
}
