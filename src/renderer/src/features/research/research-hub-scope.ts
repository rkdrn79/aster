export type ResearchHubScope = { hostId: string; workspaceId: string }

/** Session IDs are only unique within the workspace and execution host that own them. */
export function researchHubChatKey(scope: ResearchHubScope): string {
  return JSON.stringify([scope.hostId, scope.workspaceId])
}
