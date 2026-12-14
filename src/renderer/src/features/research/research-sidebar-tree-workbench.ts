import type { ResearchHomeProject } from './research-home-projects'
import {
  workbenchAgentTreeId,
  workbenchEmptyTreeId,
  workbenchTaskTreeId,
  workbenchWorktreeTreeId
} from './research-sidebar-tree-ids'
import { LEAF, type ResearchTreeWorkbench, type TreeBuilder } from './research-sidebar-tree-types'

/**
 * What is under a project's open Workbench: its terminal agents, each workspace under its own
 * heading when several have one, then the delegated tasks still in play.
 */
export function pushWorkbenchRows(
  builder: TreeBuilder,
  project: ResearchHomeProject,
  workbench: ResearchTreeWorkbench,
  spaceId: string,
  level: number
): void {
  const { rows } = builder
  const groups = workbench.groups.filter((group) => group.agents.length > 0)
  if (groups.length === 0 && workbench.tasks.length === 0) {
    rows.push({
      id: workbenchEmptyTreeId(project.key),
      kind: 'workbench-empty',
      project,
      level,
      parentId: spaceId,
      ...LEAF
    })
    return
  }
  // Why headings only for several: one workspace needs no name, as the old list had it.
  const headed = groups.length > 1
  for (const group of groups) {
    let parentId = spaceId
    let agentLevel = level
    let showAgents = true
    if (headed) {
      const { agents, ...heading } = group
      parentId = workbenchWorktreeTreeId(project.key, group.workspaceId)
      agentLevel = level + 1
      showAgents = builder.open(parentId, true)
      rows.push({
        id: parentId,
        kind: 'workbench-worktree',
        project,
        group: heading,
        count: agents.length,
        level,
        parentId: spaceId,
        expandable: true,
        expanded: showAgents
      })
    }
    if (!showAgents) {
      continue
    }
    for (const agent of group.agents) {
      rows.push({
        id: workbenchAgentTreeId(project.key, agent.id),
        kind: 'workbench-agent',
        project,
        agent,
        level: agentLevel,
        parentId,
        ...LEAF
      })
    }
  }
  for (const task of workbench.tasks) {
    rows.push({
      id: workbenchTaskTreeId(project.key, task.id),
      kind: 'workbench-task',
      project,
      task,
      level,
      parentId: spaceId,
      ...LEAF
    })
  }
}
