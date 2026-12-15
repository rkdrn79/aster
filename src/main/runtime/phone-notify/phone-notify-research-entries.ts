import type { Repo } from '../../../shared/repo-types'
import type {
  ResearchInboxItem,
  ResearchNoticeTag,
  ResearchRunEndEvent
} from '../../../shared/research/research-inbox'
import { getRepoIdFromWorktreeId, getRepoMainWorktreeId } from '../../../shared/worktree/id'
import { isDescendantOrEqual } from '../../ipc/filesystem-path-containment'
import type { PhoneNotifyRunEnd } from './phone-notify-messages'
import type { PhoneNotifyResearchEntry } from './phone-notify-research'

// What each research source becomes in the push batch (phone-notify-research.ts): an inbox item,
// a tagged notice, or a Run end, each with the key that keeps the same news to one push.

export function inboxItemPushEntry(item: ResearchInboxItem): PhoneNotifyResearchEntry {
  return {
    kind: item.kind,
    worktreeId: item.worktreeId,
    projectName: item.projectName,
    urgency: item.urgency,
    key: `item:${item.id}\0${item.contentHash}`,
    item: item.id
  }
}

export function runEndPushEntry(
  run: PhoneNotifyRunEnd,
  projectName: string
): PhoneNotifyResearchEntry {
  return {
    kind: 'run-end',
    worktreeId: run.worktreeId,
    projectName,
    urgency: 'normal',
    // The same key whichever way the end was seen (the overview poll or the Run-end event).
    key: `run:${run.worktreeId}\0${run.experiment}\0${run.run}:${run.state}`,
    run
  }
}

type PushRepo = Pick<Repo, 'id' | 'path' | 'displayName'>

/** The workspace a notice or Run end belongs to, by its id or its project's path. */
function workspaceOf(
  repos: readonly PushRepo[],
  worktreeId: string | null,
  project: string | null
): { worktreeId: string; projectName: string } | null {
  const repo = repos.find((entry) =>
    worktreeId
      ? getRepoIdFromWorktreeId(worktreeId) === entry.id
      : project !== null && isDescendantOrEqual(project, entry.path)
  )
  if (worktreeId) {
    return { worktreeId, projectName: repo?.displayName ?? 'Aster' }
  }
  return repo ? { worktreeId: getRepoMainWorktreeId(repo), projectName: repo.displayName } : null
}

const NOTICE_COLLAPSE_MS = 10 * 60_000

/**
 * A tagged research notification (watch, graph, escalation) as a push entry. One per kind and
 * project each ten minutes: a chat that keeps hitting the same wall is one alert, not a stream.
 */
export function researchNoticePushEntry(
  tag: ResearchNoticeTag,
  repos: readonly PushRepo[],
  now: number
): PhoneNotifyResearchEntry | null {
  const workspace = workspaceOf(repos, tag.worktreeId, tag.project)
  if (!workspace) {
    return null
  }
  return {
    kind: tag.kind,
    ...workspace,
    urgency: tag.kind === 'escalation' ? 'high' : 'normal',
    key: `notice:${tag.kind}:${workspace.worktreeId}:${Math.floor(now / NOTICE_COLLAPSE_MS)}`
  }
}

/** A Run-end event (workstream B's emitter) as the same entry the overview poll makes. */
export function runEndEventPushEntry(
  event: ResearchRunEndEvent,
  repos: readonly PushRepo[]
): PhoneNotifyResearchEntry | null {
  const workspace = workspaceOf(repos, event.worktreeId, event.project)
  if (!workspace) {
    return null
  }
  const runId = event.run.slice(event.run.indexOf('/') + 1)
  return runEndPushEntry(
    {
      worktreeId: workspace.worktreeId,
      experiment: event.experiment,
      experimentName: event.experiment,
      run: runId,
      runName: runId,
      state: event.state
    },
    workspace.projectName
  )
}
