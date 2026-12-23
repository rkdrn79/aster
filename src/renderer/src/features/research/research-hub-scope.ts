export type ResearchHubScope = { hostId: string; workspaceId: string }

/** Session IDs are only unique within the workspace and execution host that own them. */
export function researchHubChatKey(scope: ResearchHubScope): string {
  return JSON.stringify([scope.hostId, scope.workspaceId])
}

/** The scope a key names, or null for one this build did not write. */
export function parseResearchHubChatKey(key: string): ResearchHubScope | null {
  try {
    const parsed: unknown = JSON.parse(key)
    return Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string'
      ? { hostId: parsed[0], workspaceId: parsed[1] }
      : null
  } catch {
    return null
  }
}
