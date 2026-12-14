import type {
  ResearchGpuAgentStatus,
  ResearchGpuAllServersStatus
} from '../../shared/research/research-gpu-agent-status'
import { formatResearchWaitSeconds } from '../../shared/research/research-remote-run'
import {
  buildResearchSubmitWatchCommand,
  type ResearchSlurmActionResult
} from '../../shared/research/research-slurm-actions'
import { CLI_NAME } from '../../shared/product-brand'
import { RESEARCH_WATCH_END_TURN_NOTE } from '../specs/research-runs'
import type { CommandHandler } from '../dispatch'
import { RuntimeClientError } from '../runtime-client'
import {
  getOptionalPositiveIntegerFlag,
  getOptionalStringFlag,
  getRequiredStringFlag
} from '../flags'
import { printResult } from '../format'

/** One line per server for `gpu status --all`: what a person would compare before choosing. */
export function formatAllServers(all: ResearchGpuAllServersStatus): string {
  if (!all.servers.length) {
    return all.note ?? 'No SSH servers are set up in Aster yet.'
  }
  const rows = all.servers.map((server) => {
    const parts = [server.line]
    if (server.state === 'ok') {
      if (server.slurm) {
        parts.push(
          server.pendingJobs
            ? `${server.pendingJobs} waiting (${server.pendingGpus ?? 0} GPUs)`
            : 'no queue'
        )
        if (server.myNextStart) {
          const wait = Math.round((Date.parse(server.myNextStart) - Date.now()) / 1000)
          parts.push(
            wait > 60
              ? `your next job starts in ~${formatResearchWaitSeconds(wait)}`
              : 'your next job starts now'
          )
        }
      } else {
        parts.push('no SLURM')
      }
      if (server.budget) {
        parts.push(
          server.budget.usedGpus === null
            ? `budget ${server.budget.maxGpus}`
            : `budget ${server.budget.usedGpus}/${server.budget.maxGpus} used`
        )
      }
    } else if (server.message) {
      parts.push(server.message)
    }
    if (server.home) {
      parts.push('you are here')
    }
    return `  ${parts.join(' · ')}`
  })
  return ['All servers:', ...rows].join('\n')
}

function formatGpuStatus(status: ResearchGpuAgentStatus): string {
  const all = status.all ? formatAllServers(status.all) : null
  if (!status.servers.length) {
    return (
      all ??
      status.note ??
      'No GPU limits apply here yet. Set limits in Aster → Compute → GPU allocation.'
    )
  }
  const budgets = status.servers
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
  return all ? `${all}\n\n${budgets}` : budgets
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
    const all = flags.get('all') === true
    if (all && getOptionalStringFlag(flags, 'server')) {
      throw new RuntimeClientError('invalid_argument', 'Pass --server or --all, not both.')
    }
    const result = await client.call<ResearchGpuAgentStatus>(
      'researchGpu.status',
      { server: getOptionalStringFlag(flags, 'server'), all: all || undefined },
      // Why longer: --all reads every server over SSH.
      all ? { timeoutMs: 5 * 60_000 } : undefined
    )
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
