import type { ResearchSpace } from './research-sidebar-tree-types'

export const homeTreeId = 'home'
export const planningTreeId = 'planning'
export const computeTreeId = 'compute'

export function projectTreeId(projectKey: string): string {
  return `project:${projectKey}`
}
export function chatsTreeId(projectKey: string): string {
  return `chats:${projectKey}`
}
export function conversationTreeId(projectKey: string, tabId: string): string {
  return `chat:${projectKey}:${tabId}`
}
/** The Closed row under a project's Chats; its fold is kept with the others. */
export function closedChatsTreeId(projectKey: string): string {
  return `chats-closed:${projectKey}`
}
export function closedChatTreeId(projectKey: string, sessionId: string): string {
  return `closed-chat:${projectKey}:${sessionId}`
}
export function experimentsTreeId(projectKey: string): string {
  return `experiments:${projectKey}`
}
export function experimentTreeId(projectKey: string, experimentId: string): string {
  return `experiment:${projectKey}:${experimentId}`
}
export function experimentFilterTreeId(projectKey: string): string {
  return `experiment-filter:${projectKey}`
}
export function experimentChatTreeId(
  projectKey: string,
  experimentId: string,
  tabId: string
): string {
  return `experiment-chat:${projectKey}:${experimentId}:${tabId}`
}
/** Whether a project lists its archived Experiments; kept with the folds. */
export function archivedTreeId(projectKey: string): string {
  return `archived:${projectKey}`
}
export function terminalWorktreeTreeId(projectKey: string, workspaceId: string): string {
  return `terminal-worktree:${projectKey}:${workspaceId}`
}
export function terminalAgentTreeId(projectKey: string, tabId: string): string {
  return `terminal-agent:${projectKey}:${tabId}`
}
export function terminalTaskTreeId(projectKey: string, taskId: string): string {
  return `terminal-task:${projectKey}:${taskId}`
}
export function terminalEmptyTreeId(projectKey: string): string {
  return `terminal-empty:${projectKey}`
}
export function spaceTreeId(projectKey: string, space: ResearchSpace): string {
  return `space:${projectKey}:${space}`
}
export function moreTreeId(groupId: string): string {
  return `more:${groupId}`
}
