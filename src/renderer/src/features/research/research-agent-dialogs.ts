import { create } from 'zustand'

/** The agent dialogs that used to sit in the Workbench header, opened from anywhere in a project. */
export type ResearchAgentDialog = 'delegate' | 'loop' | 'background-tasks'

export const useResearchAgentDialog = create<{ open: ResearchAgentDialog | null }>(() => ({
  open: null
}))

export function openResearchAgentDialog(dialog: ResearchAgentDialog): void {
  useResearchAgentDialog.setState({ open: dialog })
}

export function closeResearchAgentDialog(): void {
  useResearchAgentDialog.setState({ open: null })
}
