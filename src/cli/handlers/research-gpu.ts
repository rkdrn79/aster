import type { ResearchGpuAgentStatus } from '../../shared/research/research-gpu-agent-status'
import {
  buildResearchSubmitWatchCommand,
  type ResearchSlurmActionResult
} from '../../shared/research/research-slurm-actions'
import { CLI_NAME } from '../../shared/product-brand'
import { RESEARCH_WATCH_END_TURN_NOTE } from '../specs/research-runs'
import type { CommandHandler } from '../dispatch'
import {
  getOptionalPositiveIntegerFlag,
  getOptionalStringFlag,
  getRequiredStringFlag
} from '../flags'
import { printResult } from '../format'

function formatGpuStatus(status: ResearchGpuAgentStatus): string {
  if (!status.servers.length) {
    return (
      status.note ?? 'No GPU limits apply here yet. Set limits in Aster → Compute → GPU allocation.'
    )
  }
  return status.servers
    .map((server) => {
      const lines = [
        `${server.server}: ${server.availableGpus === null ? 'usage unknown' : `${server.usedGpus}/${server.maxGpus} GPUs in use, ${server.availableGpus} budget room`}${
          server.autoRelease ? '' : ' (auto-release off)'
        }`
      ]
      if (server.error) {
        lines.push(`  could not read the queue: ${server.error}`)
      }
      for (const project of server.projects) {
        const cap = project.maxGpus === null ? 'no cap' : `cap ${project.maxGpus}`
        lines.push(
          `  ${project.name}: ${project.usedGpus} GPUs, ${cap}, ${project.priority} priority`
        )
      }
      for (const job of server.heldJobs) {
        lines.push(`  held ${job.jobId} (${job.project}, ${job.gpus} GPUs)`)
      }
      return lines.join('\n')
    })
    .join('\n\n')
}

function formatSubmitResult(result: ResearchSlurmActionResult): string {
  if (!result.ok) {
    return `Not submitted: ${result.message}`
  }
  return result.watchCommand
    ? `${result.message}\nTo wait for it: ${result.watchCommand}\n${RESEARCH_WATCH_END_TURN_NOTE}`
    : result.message
}

/** A runtime older than the hint still gets one, from the flags this command was given. */
export function withSubmitWatchCommand(
  result: ResearchSlurmActionResult,
  server: string
): ResearchSlurmActionResult {
  if (!result.ok || !result.jobId || result.watchCommand) {
    return result
  }
  const local = ['local', 'localhost'].includes(server.toLowerCase())
  return {
    ...result,
    watchCommand: buildResearchSubmitWatchCommand({
      cliName: CLI_NAME,
      jobId: result.jobId,
      server: local ? null : server,
      linkedRun: result.linkedRun?.run ?? null
    })
  }
}

export const RESEARCH_GPU_HANDLERS: Record<string, CommandHandler> = {
  'gpu status': async ({ client, flags, json }) => {
    const result = await client.call<ResearchGpuAgentStatus>('researchGpu.status', {
      server: getOptionalStringFlag(flags, 'server')
    })
    printResult(result, json, formatGpuStatus)
  },
  'gpu submit': async ({ client, flags, json }) => {
    const server = getRequiredStringFlag(flags, 'server')
    const response = await client.call<ResearchSlurmActionResult>('researchGpu.submit', {
      server,
      project: getRequiredStringFlag(flags, 'project'),
      workDir: getRequiredStringFlag(flags, 'workdir'),
      script: getOptionalStringFlag(flags, 'script'),
      command: getOptionalStringFlag(flags, 'run'),
      gpus: getOptionalPositiveIntegerFlag(flags, 'gpus'),
      partition: getOptionalStringFlag(flags, 'partition'),
      cpusPerTask: getOptionalPositiveIntegerFlag(flags, 'cpus'),
      memory: getOptionalStringFlag(flags, 'mem'),
      timeLimit: getOptionalStringFlag(flags, 'time'),
      jobName: getOptionalStringFlag(flags, 'name'),
      linkRun: getOptionalStringFlag(flags, 'link-run'),
      runProject: getOptionalStringFlag(flags, 'run-project'),
      dryRun: flags.get('dry-run') === true
    })
    const result = { ...response, result: withSubmitWatchCommand(response.result, server) }
    printResult(result, json, formatSubmitResult)
    if (!result.result.ok) {
      process.exitCode = 1
    }
  }
}
