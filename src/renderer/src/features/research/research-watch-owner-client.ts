import type { ResearchRunWatchSummary } from '../../../../shared/research/research-run-agent-status'
import type { ResearchWatchParkedDecision } from '../../../../shared/research/research-watch-parked'
import {
  callResearchHost,
  researchRecordsTarget,
  researchRecordsUseIpc,
  type ResearchRecordsHost
} from './research-host-records'

/**
 * Asks the host that runs the project what to do with results kept for a closed chat: reopen it
 * and send them there, or have `to` take over. The host refuses anyone but the person.
 */
export function decideResearchWatchParked(
  host: ResearchRecordsHost,
  input: {
    owner: string
    action: 'reopen' | 'takeover'
    to?: string
    /** What the person calls the closed chat, for the line the chat taking over reads. */
    ownerName?: string
  }
): Promise<ResearchWatchParkedDecision> {
  return callResearchHost<ResearchWatchParkedDecision>(host, 'researchRun.watchParked', input)
}

/** The watches that wake this chat, active only; empty where the host cannot be asked. */
async function chatWatches(
  host: ResearchRecordsHost,
  sessionId: string
): Promise<ResearchRunWatchSummary[]> {
  const ipc = researchRecordsUseIpc(host.hostId) ? window.api.researchWatches?.list : undefined
  if (ipc) {
    return ipc({ owner: sessionId })
  }
  if (!researchRecordsTarget(host.hostId)) {
    return []
  }
  const answer = await callResearchHost<{ watches: ResearchRunWatchSummary[] }>(
    host,
    'researchRun.watchList',
    { all: false, owner: sessionId }
  )
  return answer.watches
}

/**
 * How many jobs and Runs a chat still waits on: its active watches. One cheap list call; an older
 * host that ignores the owner filter is narrowed here.
 */
export async function researchChatWaitingCount(
  host: ResearchRecordsHost,
  sessionId: string
): Promise<{ jobs: number; runs: number }> {
  const mine = (await chatWatches(host, sessionId)).filter(
    (watch) => watch.state === 'active' && watch.owner === `chat ${sessionId}`
  )
  const jobs = mine.filter((watch) => watch.kind === 'job').length
  return { jobs, runs: mine.length - jobs }
}
