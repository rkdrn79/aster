// What `aster research wait` prints once, at the end: one line per item, the log tail of what
// failed, and on a timeout the watch that carries on.

import type { ResearchWaitResult } from './research-wait-loop'
import {
  formatResearchWaitDuration,
  researchWaitHandoverCommand,
  type ResearchWaitObservation,
  type ResearchWaitRequest
} from './research-wait'

type FormatInput = {
  cliName: string
  request: ResearchWaitRequest
  result: ResearchWaitResult
}

function label(item: ResearchWaitObservation): string {
  const where = item.host ? ` (${item.host})` : ''
  return item.kind === 'job'
    ? `job ${item.id}${item.name ? ` ${item.name}` : ''}${where}`
    : `run ${item.id}${where}`
}

function itemLine(item: ResearchWaitObservation): string {
  const metrics = item.lastMetrics ? ` · last ${item.lastMetrics}` : ''
  if (item.phase === 'ended') {
    const parts = [
      item.stateText,
      item.exitCode === null ? null : `exit ${item.exitCode}`,
      item.elapsed ? `elapsed ${item.elapsed}` : null,
      item.reason
    ].filter(Boolean)
    return `${label(item)}: ${parts.join(', ')}${metrics}`
  }
  const waiting = item.phase === 'running' ? 'still running' : 'still queued'
  const state = [item.stateText, item.elapsed ? `elapsed ${item.elapsed}` : null, item.reason]
    .filter(Boolean)
    .join(', ')
  return `${label(item)}: ${waiting} (${state})${metrics}`
}

function logLines(item: ResearchWaitObservation): string[] {
  return item.phase === 'ended' && item.outcome !== 'succeeded' && item.logTail.length
    ? ['  last log lines:', ...item.logTail.map((line) => `    ${line}`)]
    : []
}

function breakdown(items: readonly ResearchWaitObservation[]): string {
  const counts = new Map<string, number>()
  for (const item of items) {
    const key = item.outcome === 'unknown' ? 'ended, state unknown' : (item.outcome ?? 'ended')
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts].map(([key, count]) => `${count} ${key}`).join(', ')
}

function header({ request, result }: FormatInput): string {
  const noun = request.kind === 'job' ? 'job' : 'Run'
  const total = result.items.length
  const ended = result.items.filter((item) => item.phase === 'ended')
  if (result.timedOut) {
    return `Still running after ${formatResearchWaitDuration(request.timeoutMs)}: ${result.unfinished.length} of ${total} ${noun}${total === 1 ? '' : 's'} ${result.unfinished.length === 1 ? 'has' : 'have'} not ended.`
  }
  if (total === 1) {
    return `The ${noun} ended: ${breakdown(ended)}.`
  }
  return result.unfinished.length
    ? `${ended.length} of ${total} ${noun}s ended (${breakdown(ended)}); ${result.unfinished.length} still running.`
    : `All ${total} ${noun}s ended: ${breakdown(ended)}.`
}

/** The watch command(s) that take over the unfinished items; empty unless the wait timed out. */
export function researchWaitHandover(input: FormatInput): string[] {
  const { cliName, request, result } = input
  return result.timedOut && result.unfinished.length
    ? [researchWaitHandoverCommand({ cliName, request, unfinished: result.unfinished })]
    : []
}

export function formatResearchWaitSummary(input: FormatInput): string {
  const { result } = input
  if (result.outcome === 'error') {
    return `Wait failed: ${result.error ?? 'unknown error'}`
  }
  const ended = result.items.filter((item) => item.phase === 'ended')
  const rest = result.items.filter((item) => item.phase !== 'ended')
  const lines = [header(input)]
  for (const item of [...ended, ...rest]) {
    lines.push(itemLine(item), ...logLines(item))
  }
  const handover = researchWaitHandover(input)
  if (handover.length) {
    lines.push(
      '',
      'Hand it over to a watch, which keeps going after this command ends, then end your turn:',
      ...handover.map((command) => `  ${command}`),
      'Aster wakes you once when it fires.'
    )
  }
  return lines.join('\n')
}

/** `--json`: the same facts, machine readable. */
export function researchWaitJson(input: FormatInput): Record<string, unknown> {
  const { request, result } = input
  return {
    outcome: result.outcome,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    kind: result.kind,
    mode: result.mode,
    elapsedSeconds: Math.round(result.elapsedMs / 1000),
    polls: result.polls,
    error: result.error,
    items: result.items,
    unfinished: result.unfinished,
    handover: researchWaitHandover(input),
    timeoutSeconds: Math.round(request.timeoutMs / 1000)
  }
}
