import { ipcRenderer } from 'electron'
import type {
  ResearchRunWatchSummary,
  ResearchRunWatchWoken
} from '../../shared/research/research-run-agent-status'

export type ResearchWatchesApi = {
  /** Watches agents set with `research watch`, newest last; active only unless `all`. */
  list: (input?: {
    workspacePath?: string
    targetId?: string | null
    all?: boolean
    /** Only watches that wake this chat (its session id). */
    owner?: string
  }) => Promise<ResearchRunWatchSummary[]>
  /**
   * Wakes the agent for events held after downtime: one watch or sweep by id, or `all`. A watch
   * summary's `fired[].delivery.state === 'held'` marks them.
   */
  wake: (input: { id?: string; all?: boolean }) => Promise<ResearchRunWatchWoken>
}

export const researchWatchesApi: ResearchWatchesApi = {
  list: (input) => ipcRenderer.invoke('researchWatches:list', input),
  wake: (input) => ipcRenderer.invoke('researchWatches:wake', input)
}
