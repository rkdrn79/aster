import { ipcRenderer } from 'electron'
import type {
  ResearchMemoryList,
  ResearchMemoryReason,
  ResearchMemoryRecord,
  ResearchMemoryView
} from '../../shared/research/research-memory'

type Workspace = { workspacePath: string }

/** Local catalog projects only: the project's reviewed memory, decided as the person. */
export type ResearchMemoryApi = {
  list: (params: Workspace & { view?: ResearchMemoryView }) => Promise<ResearchMemoryList>
  decide: (
    params: Workspace & {
      id: string
      decision: 'approved' | 'rejected' | 'deferred'
      reason: ResearchMemoryReason | null
      note: string | null
    }
  ) => Promise<{ record: ResearchMemoryRecord }>
  edit: (
    params: Workspace & { id: string; summary?: string; pinned?: boolean; keep?: boolean }
  ) => Promise<{ record: ResearchMemoryRecord }>
  retire: (params: Workspace & { id: string }) => Promise<{ record: ResearchMemoryRecord }>
  restore: (params: Workspace & { id: string }) => Promise<{ record: ResearchMemoryRecord }>
}

export const researchMemoryApi: ResearchMemoryApi = {
  list: (params) => ipcRenderer.invoke('researchMemory:list', params),
  decide: (params) => ipcRenderer.invoke('researchMemory:decide', params),
  edit: (params) => ipcRenderer.invoke('researchMemory:edit', params),
  retire: (params) => ipcRenderer.invoke('researchMemory:retire', params),
  restore: (params) => ipcRenderer.invoke('researchMemory:restore', params)
}
