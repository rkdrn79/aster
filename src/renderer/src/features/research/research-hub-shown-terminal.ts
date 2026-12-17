import { create } from 'zustand'
import { researchHubChatKey, type ResearchHubScope } from './research-hub-scope'

/** Which terminal each project's hub shows in place of its chat; none shows the chat. */
export const useResearchHubShownTerminal = create<{ byScope: Readonly<Record<string, string>> }>(
  () => ({ byScope: {} })
)

export function useResearchHubShownTerminalId(scope: ResearchHubScope | null): string | null {
  return useResearchHubShownTerminal((state) =>
    scope ? (state.byScope[researchHubChatKey(scope)] ?? null) : null
  )
}

/** Shows a terminal in the hub's main area, or the chat again for null. */
export function showResearchHubTerminal(
  scope: ResearchHubScope,
  terminalTabId: string | null
): void {
  const key = researchHubChatKey(scope)
  const current = useResearchHubShownTerminal.getState().byScope[key] ?? null
  if (current === terminalTabId) {
    return
  }
  const byScope = { ...useResearchHubShownTerminal.getState().byScope }
  if (terminalTabId) {
    byScope[key] = terminalTabId
  } else {
    delete byScope[key]
  }
  useResearchHubShownTerminal.setState({ byScope })
}
