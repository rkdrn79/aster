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
export function newChatTreeId(projectKey: string): string {
  return `new-chat:${projectKey}`
}
export function conversationTreeId(projectKey: string, tabId: string): string {
  return `chat:${projectKey}:${tabId}`
}
export function experimentsTreeId(projectKey: string): string {
  return `experiments:${projectKey}`
}
export function newExperimentTreeId(projectKey: string): string {
  return `new-experiment:${projectKey}`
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
export function workbenchWorktreeTreeId(projectKey: string, workspaceId: string): string {
  return `workbench-worktree:${projectKey}:${workspaceId}`
}
export function workbenchAgentTreeId(projectKey: string, tabId: string): string {
  return `workbench-agent:${projectKey}:${tabId}`
}
export function workbenchTaskTreeId(projectKey: string, taskId: string): string {
  return `workbench-task:${projectKey}:${taskId}`
}
export function workbenchEmptyTreeId(projectKey: string): string {
  return `workbench-empty:${projectKey}`
}
export function spaceTreeId(projectKey: string, space: ResearchSpace): string {
  return `space:${projectKey}:${space}`
}
export function moreTreeId(groupId: string): string {
  return `more:${groupId}`
}
