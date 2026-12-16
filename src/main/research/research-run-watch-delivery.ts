import { randomUUID } from 'node:crypto'
import { formatResearchRunName } from '../../shared/research/research-run-reference'
import {
  isResearchJobWatch,
  type ResearchJobWatch,
  type ResearchRunWatch,
  type ResearchWatch,
  type ResearchWatchEvent,
  type ResearchWatchOwner
} from '../../shared/research/research-run-watch'
import { describeResearchWatchRunState } from '../../shared/research/research-run-watch-evaluation'
import { describeResearchJobState } from '../../shared/research/research-job-watch'
import type { ResearchNoticeTag } from '../../shared/research/research-inbox'
import type { RuntimeTerminalAgentStatusState } from '../../shared/runtime-terminal-contracts'
import type { RuntimeAgentPromptWriteOptions } from '../runtime/runtime-terminal-contracts'
import { researchRunStatusCommand } from './research-run-watch-advance'
import {
  deliverResearchWatchToChat,
  type ResearchWatchChatDelivery
} from './research-watch-chat-delivery'

/** What a watch uses of the Orca runtime: agent status, settlement, the prompt writer, alerts. */
export type ResearchWatchRuntime = {
  getTerminalAgentStatus(
    handle: string
  ): Promise<{ isRunningAgent: boolean; status: RuntimeTerminalAgentStatusState }>
  waitForTerminal(
    handle: string,
    options: { condition: 'tui-idle'; timeoutMs: number }
  ): Promise<{ satisfied: boolean }>
  sendTerminalAgentPrompt(
    handle: string,
    prompt: string,
    options: RuntimeAgentPromptWriteOptions
  ): Promise<unknown>
  resolveTerminalPane(paneKey: string): { handle: string }
  dispatchPluginNotification(input: {
    pluginId: string
    title: string
    body?: string
    research?: ResearchNoticeTag
  }): Promise<{ delivered: boolean }>
  /** Builds the chat host if nothing has yet; absent where chats never run. */
  ensureStructuredAgentSessionHost?(): Promise<void>
}

export type ResearchWatchDeliveryResult =
  | { state: 'delivered'; detail: string }
  /** Nothing was typed; the next pass tries again. `waitingFor` says a wait on purpose (not a
   *  failure): the chat is busy, so the events keep merging into one wake-up. */
  | { state: 'retry'; detail: string; waitingFor?: 'busy' }
  /** Nothing was typed, and no retry would change that. */
  | { state: 'failed'; detail: string }
  /** Nothing was typed: the owner chat's tab is closed though the chat exists. It waits for the
   *  person, who reopens that chat or has another take over. */
  | { state: 'parked'; detail: string; reason: 'owner-closed' }

const SETTLE_WAIT_MS = 2_000

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function liveTerminalHandle(
  runtime: ResearchWatchRuntime,
  owner: ResearchWatchOwner
): Promise<string | null> {
  if (owner.terminalHandle) {
    try {
      await runtime.getTerminalAgentStatus(owner.terminalHandle)
      return owner.terminalHandle
    } catch {
      // A reminted pane keeps its pane key; resolve through it below.
    }
  }
  if (!owner.paneKey) {
    return null
  }
  try {
    return runtime.resolveTerminalPane(owner.paneKey).handle
  } catch {
    return null
  }
}

async function agentReadyForInput(
  runtime: ResearchWatchRuntime,
  handle: string
): Promise<string | null> {
  const status = await runtime.getTerminalAgentStatus(handle)
  if (!status.isRunningAgent) {
    return 'no agent is running in the owner terminal'
  }
  if (status.status === 'working' || status.status === 'permission') {
    return `the owner agent is ${status.status === 'working' ? 'mid-turn' : 'waiting on a permission prompt'}`
  }
  return null
}

/**
 * Types the message into the owner's agent only when its turn is over and its composer is
 * settled: the same tui-idle reading orchestration uses before it types a mailbox pointer, and
 * the runtime's one agent-prompt writer (bracketed paste, per-PTY serialization).
 */
async function deliverToTerminal(
  runtime: ResearchWatchRuntime,
  owner: ResearchWatchOwner,
  text: string
): Promise<ResearchWatchDeliveryResult> {
  const handle = await liveTerminalHandle(runtime, owner)
  if (!handle) {
    return { state: 'retry', detail: 'the owner terminal is not open' }
  }
  const notReady = await agentReadyForInput(runtime, handle).catch(errorText)
  if (notReady) {
    return { state: 'retry', detail: notReady }
  }
  const settled = await runtime
    .waitForTerminal(handle, { condition: 'tui-idle', timeoutMs: SETTLE_WAIT_MS })
    .catch(() => null)
  if (!settled?.satisfied) {
    return { state: 'retry', detail: 'the owner agent has not settled at its prompt' }
  }
  try {
    await runtime.sendTerminalAgentPrompt(handle, text, {
      inputKind: 'driving',
      acceptQueued: true,
      requestId: randomUUID(),
      observationTimeoutMs: 0,
      // Re-read right before the bytes go out: a turn that started meanwhile refuses the write.
      beforeWrite: async () => {
        const reason = await agentReadyForInput(runtime, handle)
        if (reason) {
          throw new Error(reason)
        }
      }
    })
    return { state: 'delivered', detail: `typed into ${handle}` }
  } catch (error) {
    return { state: 'retry', detail: errorText(error).slice(0, 300) }
  }
}

/**
 * `delivery` is how a busy chat is treated (see `ResearchWatchChatDelivery`); a terminal agent
 * is typed into only between turns whatever it is.
 */
export function deliverResearchWatchMessage(
  runtime: ResearchWatchRuntime,
  owner: ResearchWatchOwner,
  operationId: string,
  text: string,
  delivery: ResearchWatchChatDelivery = 'queue'
): Promise<ResearchWatchDeliveryResult> {
  return owner.agentSessionId
    ? deliverResearchWatchToChat(
        runtime.ensureStructuredAgentSessionHost?.bind(runtime),
        owner.agentSessionId,
        operationId,
        text,
        delivery
      )
    : deliverToTerminal(runtime, owner, text)
}

/** The tag a watch's notices carry: its project, when it has one. */
export function researchWatchNoticeTag(
  watch: ResearchWatch,
  kind: 'watch' | 'watch-failure'
): ResearchNoticeTag {
  return {
    kind,
    project: isResearchJobWatch(watch) ? watch.job.workDir : watch.run.projectPath,
    worktreeId: null
  }
}

/**
 * Desktop banner plus paired phones, through the runtime's generic notification lane. `research`
 * names the kind and project, so a phone push says it in fixed words (phone-notify-research.ts).
 */
export async function notifyResearchWatchEvent(
  runtime: ResearchWatchRuntime,
  title: string,
  body: string,
  research?: ResearchNoticeTag
): Promise<void> {
  await runtime
    .dispatchPluginNotification({
      pluginId: 'Research',
      title,
      body,
      ...(research ? { research } : {})
    })
    .catch((error: unknown) => console.warn('[research-watch] notification failed', error))
}

const END_CONDITIONS = new Set(['exit', 'failed', 'succeeded'])

/** Short on purpose: it lands in a long conversation, and the agent can ask for more. */
function formatJobWatchDelivery(
  watch: ResearchJobWatch,
  events: readonly ResearchWatchEvent[]
): string {
  const { job } = watch
  const where = job.hostLabel ? ` on ${job.hostLabel}` : ''
  const lines = [
    `[Aster job watch ${watch.id}] SLURM job ${job.jobId}${job.name ? ` (${job.name})` : ''}${where}: ${describeResearchJobState(watch.jobState)}`,
    ...events.map((event) =>
      event.implicit
        ? '- the job ended, so this watch closed'
        : END_CONDITIONS.has(event.condition)
          ? `- ${event.condition} fired`
          : `- ${event.condition} fired: ${event.evidence}`
    )
  ]
  if (watch.logTail.length) {
    lines.push(`Last log lines${job.stdoutPath ? ` (${job.stdoutPath})` : ''}:`)
    lines.push(...watch.logTail.map((line) => `  ${line}`))
  }
  if (watch.message) {
    lines.push(`Your note: ${watch.message}`)
  }
  return lines.join('\n')
}

export function researchWatchTitle(watch: ResearchWatch, event: ResearchWatchEvent): string {
  const what = event.implicit ? 'ended' : event.condition
  return isResearchJobWatch(watch)
    ? `Job ${watch.job.jobId}${watch.job.name ? ` ${watch.job.name}` : ''}: ${what}`
    : `Run ${formatResearchRunName(watch.run)}: ${what}`
}

export function formatResearchWatchDelivery(
  watch: ResearchWatch,
  events: readonly ResearchWatchEvent[]
): string {
  return isResearchJobWatch(watch)
    ? formatJobWatchDelivery(watch, events)
    : formatRunWatchDelivery(watch, events)
}

function formatRunWatchDelivery(
  watch: ResearchRunWatch,
  events: readonly ResearchWatchEvent[]
): string {
  const latest = events.at(-1)
  const where = watch.run.hostLabel ? ` on ${watch.run.hostLabel}` : ''
  const lines = [
    `[Aster research watch ${watch.id}] Run ${formatResearchRunName(watch.run)}${where}:`,
    ...events.map((event) =>
      event.implicit
        ? `- the Run ended, so this watch closed: ${event.evidence}`
        : `- ${event.condition} fired: ${event.evidence}`
    ),
    `Now: ${describeResearchWatchRunState(latest?.runState ?? null, latest?.lastMetrics ?? null)}`
  ]
  if (watch.message) {
    lines.push(`Your note: ${watch.message}`)
  }
  lines.push(`Details: ${researchRunStatusCommand(watch)}`)
  return lines.join('\n')
}
