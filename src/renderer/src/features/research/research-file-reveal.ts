import { useAppStore } from '@/store'
import { openResearchPanel } from './research-panel-dock-store'

/** "Show in Files": opens (or shows) the Files panel beside the chat and selects the file in it. */
export function showFileInResearchFiles(worktreeId: string, filePath: string): void {
  openResearchPanel({ kind: 'files' }, { placement: 'side' })
  useAppStore.getState().revealInExplorer(worktreeId, filePath)
}
