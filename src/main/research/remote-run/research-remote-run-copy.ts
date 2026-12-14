import { Buffer } from 'node:buffer'
import {
  buildPidProbeCommand,
  REMOTE_LAUNCH_LOG
} from '../../../shared/research/research-remote-launch'
import {
  buildSlurmJobTrackingCommand,
  isTerminalResearchJobState,
  parseSlurmJobTrackingOutput,
  type ResearchSlurmJobObservation
} from '../../../shared/research/research-slurm-accounting'
import type { ResearchHostOps } from './research-host-ops'
import type { ResearchRemoteActiveRun } from './research-remote-run-store'

/** What a pass of the copy-back reads from the server and writes into the home Run. */

/** One pass copies at most this much of a file; a bigger backlog is caught up over later passes. */
const PASS_BYTES = 256 * 1024
export const METRICS_PASSES = 8
/** A log this far behind is skipped to its tail, with a line saying so. */
const LOG_BACKLOG_BYTES = 2 * 1024 * 1024
const LAUNCH_LOG_TAIL_BYTES = 4000

/** Whole lines from `offset`, never a half line another process is still writing. */
export async function readCompleteLines(
  ops: Pick<ResearchHostOps, 'size' | 'readChunk'>,
  path: string,
  offset: number,
  maxBytes: number
): Promise<{ text: string; nextOffset: number; size: number | null }> {
  const size = await ops.size(path)
  if (size === null || size <= offset) {
    return { text: '', nextOffset: size !== null && size < offset ? 0 : offset, size }
  }
  const chunk = await ops.readChunk(path, offset, Math.min(maxBytes, size - offset))
  if (!chunk || chunk.length === 0) {
    return { text: '', nextOffset: offset, size }
  }
  // Why cut at the last newline: the writer may be mid-line, and the next pass finishes it.
  const lastBreak = chunk.lastIndexOf(0x0a)
  const whole = lastBreak === -1 ? 0 : lastBreak + 1
  // A line longer than a whole pass would never complete; take it as it is.
  const take = whole === 0 && chunk.length >= maxBytes ? chunk.length : whole
  return {
    text: chunk.subarray(0, take).toString('utf8'),
    nextOffset: offset + take,
    size
  }
}

export async function copyMetrics(
  remote: Pick<ResearchHostOps, 'size' | 'readChunk'>,
  home: ResearchHostOps,
  from: string,
  to: string,
  offset: number
): Promise<number> {
  let next = offset
  for (let pass = 0; pass < METRICS_PASSES; pass += 1) {
    const read = await readCompleteLines(remote, from, next, PASS_BYTES)
    if (read.text) {
      await home.appendText(to, read.text)
    }
    const advanced = read.nextOffset !== next
    next = read.nextOffset
    if (!advanced || read.size === null || next >= read.size) {
      break
    }
  }
  return next
}

export async function copyLog(
  remote: Pick<ResearchHostOps, 'size' | 'readChunk'>,
  home: ResearchHostOps,
  from: string,
  to: string,
  offset: number,
  server: string,
  passes: number
): Promise<number> {
  const size = await remote.size(from)
  if (size === null) {
    return offset
  }
  let next = offset
  if (size - next > LOG_BACKLOG_BYTES) {
    const skipTo = size - PASS_BYTES
    const skipped = skipTo - next
    await home.appendText(
      to,
      `[aster] skipped ${Math.round(skipped / 1024)} KiB of the log; the full log stays on ${server}\n`
    )
    next = skipTo
  }
  for (let pass = 0; pass < passes; pass += 1) {
    const read = await readCompleteLines(remote, from, next, PASS_BYTES)
    if (read.text) {
      await home.appendText(to, read.text)
    }
    const advanced = read.nextOffset !== next
    next = read.nextOffset
    if (!advanced || read.size === null || next >= read.size) {
      break
    }
  }
  return next
}

export async function observeJob(
  remote: ResearchHostOps,
  jobId: string
): Promise<ResearchSlurmJobObservation | null> {
  const result = await remote.exec(buildSlurmJobTrackingCommand([jobId]), 30_000)
  if (!result.ok) {
    return null
  }
  return parseSlurmJobTrackingOutput(result.stdout).jobs.get(jobId) ?? null
}

export async function launcherIsAlive(
  remote: ResearchHostOps,
  run: ResearchRemoteActiveRun,
  observed: ResearchSlurmJobObservation | null
): Promise<boolean | null> {
  if (run.launcher === 'slurm') {
    return observed ? !isTerminalResearchJobState(observed.state) : null
  }
  if (run.pid === null) {
    return null
  }
  const result = await remote.exec(buildPidProbeCommand(run.pid), 15_000)
  return result.ok ? result.stdout.trim() === 'alive' : null
}

export async function launchLogTail(
  remote: Pick<ResearchHostOps, 'size' | 'readChunk'>,
  run: Pick<ResearchRemoteActiveRun, 'runDirectory'>
): Promise<string> {
  const path = `${run.runDirectory}/${REMOTE_LAUNCH_LOG}`
  const size = await remote.size(path).catch(() => null)
  if (size === null || size === 0) {
    return ''
  }
  const chunk = await remote.readChunk(
    path,
    Math.max(0, size - LAUNCH_LOG_TAIL_BYTES),
    LAUNCH_LOG_TAIL_BYTES
  )
  return (chunk ?? Buffer.alloc(0)).toString('utf8').trim().split('\n').slice(-6).join('\n')
}
