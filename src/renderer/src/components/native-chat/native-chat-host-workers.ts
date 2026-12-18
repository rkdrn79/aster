// A chat's host workers as rows of its subagents chip: the art director a Figure agent asked its
// host for is a worker of that chat, not a chat of its own (research-host-workers.ts).

import type { Tab } from '../../../../shared/tab-types'
import { translate } from '@/i18n/i18n'
import type { ResearchHostWorker } from '@/features/research/research-host-workers'
import type { NativeChatOrchestrationWorker } from './native-chat-orchestration-workers'

const STATES: Record<ResearchHostWorker['state'], NativeChatOrchestrationWorker['state']> = {
  starting: 'dispatched',
  working: 'working',
  // An idle art director waits for the next request: its round is done.
  idle: 'completed',
  done: 'completed',
  failed: 'failed'
}

/** What the row says: an art director by its figure, any other worker by the host's own label. */
export function hostWorkerName(worker: Pick<ResearchHostWorker, 'kind' | 'label' | 'target'>) {
  const figure = worker.target?.split('/').at(-1)
  return worker.kind === 'art-director' && figure
    ? translate('components.native-chat.workers.artDirector', 'Art director · {{figure}}', {
        figure
      })
    : worker.label
}

/** The chat's host workers, each with its own tab to open when this window has it. */
export function nativeChatHostWorkers(
  workers: readonly ResearchHostWorker[],
  parentPaneKey: string,
  tabsByWorktree: Readonly<Record<string, readonly Tab[]>>
): NativeChatOrchestrationWorker[] {
  if (workers.length === 0) {
    return []
  }
  const tabs = new Map<string, Tab>()
  for (const list of Object.values(tabsByWorktree)) {
    for (const tab of list) {
      if (tab.contentType === 'agent-session') {
        tabs.set(tab.entityId, tab)
      }
    }
  }
  return workers.map((worker) => ({
    paneKey: `host-worker:${worker.sessionId}`,
    parentPaneKey,
    name: hostWorkerName(worker),
    state: STATES[worker.state],
    tab: tabs.get(worker.sessionId) ?? null,
    activity: null,
    updatedAt: null
  }))
}
