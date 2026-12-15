import type { ResearchInboxItem } from '../../../shared/research/research-inbox'
import {
  isResearchJobWatch,
  type ResearchWatch,
  type ResearchWatchOwner
} from '../../../shared/research/research-run-watch'
import { splitWorktreeId } from '../../../shared/worktree/id'
import { isDescendantOrEqual } from '../../ipc/filesystem-path-containment'
import {
  deliverResearchWatchMessage,
  type ResearchWatchRuntime
} from '../research-run-watch-delivery'
import { researchWatchOwnerKey } from '../research-watch-batch-pass'
import { researchWatchGroupOperationId } from '../research-watch-chat-delivery'

type PausedRunItem = Extract<ResearchInboxItem, { kind: 'remote-run-paused' }>

export function pausedRemoteRunNote(run: string, server: string): string {
  return [
    `[Aster] ${run} runs on ${server}, and the Aster desktop that copies its results back is not connected now.`,
    'It keeps running there; its state and results arrive when the desktop reconnects.',
    'Do not wait for it: carry on with other ready work, and look at it again later.'
  ].join('\n')
}

/** The chats watching this Run (one message per chat), from the host's watch list. */
function watchersOf(item: PausedRunItem, watches: readonly ResearchWatch[]): ResearchWatchOwner[] {
  const root = splitWorktreeId(item.worktreeId)?.worktreePath ?? null
  const owners = new Map<string, ResearchWatchOwner>()
  for (const watch of watches) {
    if (isResearchJobWatch(watch) || watch.state !== 'active' || !watch.owner) {
      continue
    }
    const sameRun = `${watch.run.experiment}/${watch.run.runId}` === item.ref.run
    if (sameRun && (!root || isDescendantOrEqual(watch.run.projectPath, root))) {
      owners.set(researchWatchOwnerKey(watch.owner), watch.owner)
    }
  }
  return [...owners.values()]
}

/**
 * Tells each chat watching a desktop-carried Run, once, that its results wait for the desktop
 * (docs/ASTER-MAC-OFF.md D6), so the agent moves on instead of waiting. The caller sends it only
 * for an item it has not pushed before.
 */
export async function notePausedRemoteRun(
  runtime: ResearchWatchRuntime,
  item: PausedRunItem,
  watches: readonly ResearchWatch[]
): Promise<void> {
  for (const owner of watchersOf(item, watches)) {
    const key = researchWatchOwnerKey(owner)
    const operationId = researchWatchGroupOperationId(
      `paused:${key}`,
      [item.id, item.contentHash],
      Date.parse(item.at) || 0
    )
    const result = await deliverResearchWatchMessage(
      runtime,
      owner,
      operationId,
      pausedRemoteRunNote(item.ref.run, item.ref.server),
      'queue'
    )
    if (result.state !== 'delivered') {
      console.warn(`[research-attention] paused Run note not delivered: ${result.detail}`)
    }
  }
}
