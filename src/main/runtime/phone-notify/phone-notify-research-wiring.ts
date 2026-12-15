import type { Repo } from '../../../shared/repo-types'
import type {
  ResearchInboxItem,
  ResearchRunEndSubscribe
} from '../../../shared/research/research-inbox'
import { getRepoIdFromWorktreeId } from '../../../shared/worktree/id'
import type { MobileNotificationEvent } from '../runtime-mobile-notification-controller'
import type { PhoneNotifyMessage, PhoneNotifyRunEnd } from './phone-notify-messages'
import { PhoneNotifyResearchBatcher } from './phone-notify-research'
import {
  inboxItemPushEntry,
  researchNoticePushEntry,
  runEndEventPushEntry,
  runEndPushEntry
} from './phone-notify-research-entries'

// Every research push a server sends goes through one batcher: new inbox items, tagged research
// notifications (watch, graph, escalation) and Run ends, whichever way each was seen.

export type PhoneNotifyResearchWiring = {
  /** The host's notification stream; only tagged research notifications are pushed. */
  onNotification(event: MobileNotificationEvent): void
  /** A Run end the overview poll saw. */
  onRunEnded(run: PhoneNotifyRunEnd): void
  /** Sends what is due now; the timer does this on its own. */
  flush(): Promise<void>
  stop(): void
}

export function startPhoneNotifyResearch(input: {
  send: (message: PhoneNotifyMessage) => Promise<void>
  repos: () => readonly Pick<Repo, 'id' | 'path' | 'displayName'>[]
  /** Starts the attention service's push passes; returns their stop. */
  startInboxPushes?: (onNew: (items: readonly ResearchInboxItem[]) => void) => () => void
  /** Workstream B's `onResearchRunEnd` (workers/research-run-end-events.ts), once it exists. */
  onRunEnd?: ResearchRunEndSubscribe | null
  now?: () => number
  tickMs?: number
}): PhoneNotifyResearchWiring {
  const now = input.now ?? Date.now
  const batcher = new PhoneNotifyResearchBatcher({ send: input.send, now })
  batcher.start(input.tickMs)
  const enqueue = (entry: Parameters<PhoneNotifyResearchBatcher['enqueue']>[0] | null): void => {
    if (entry) {
      void batcher.enqueue(entry)
    }
  }
  const projectName = (worktreeId: string): string =>
    input.repos().find((repo) => repo.id === getRepoIdFromWorktreeId(worktreeId))?.displayName ??
    'Aster'
  const stopInbox = input.startInboxPushes?.((items) => {
    for (const item of items) {
      enqueue(inboxItemPushEntry(item))
    }
  })
  const stopRunEnds = input.onRunEnd?.((event) =>
    enqueue(runEndEventPushEntry(event, input.repos()))
  )
  return {
    onNotification: (event) => {
      if (event.type === 'notification' && event.source === 'plugin' && event.research) {
        enqueue(researchNoticePushEntry(event.research, input.repos(), now()))
      }
    },
    onRunEnded: (run) => enqueue(runEndPushEntry(run, projectName(run.worktreeId))),
    flush: () => batcher.flush(),
    stop: () => {
      stopInbox?.()
      stopRunEnds?.()
      batcher.stop()
    }
  }
}
