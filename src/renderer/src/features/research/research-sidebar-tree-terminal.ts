import type { ResearchHomeProject } from './research-home-projects'
import {
  terminalAgentTreeId,
  terminalEmptyTreeId,
  terminalTaskTreeId,
  terminalWorktreeTreeId
} from './research-sidebar-tree-ids'
import { LEAF, type ResearchTreeTerminal, type TreeBuilder } from './research-sidebar-tree-types'

/**
 * What is under a project's open Workbench: its terminal agents, each workspace under its own
 * heading when several have one, then the delegated tasks still in play.
 */
export function pushTerminalRows(
  builder: TreeBuilder,
  project: ResearchHomeProject,
  terminal: ResearchTreeTerminal,
  spaceId: string,
  level: number
): void {
  const { rows } = builder
  const groups = terminal.groups.filter((group) => group.agents.length > 0)
  if (groups.length === 0 && terminal.tasks.length === 0) {
    rows.push({
      id: terminalEmptyTreeId(project.key),
      kind: 'terminal-empty',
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
      parentId = terminalWorktreeTreeId(project.key, group.workspaceId)
      agentLevel = level + 1
      showAgents = builder.open(parentId, true)
      rows.push({
        id: parentId,
        kind: 'terminal-worktree',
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
        id: terminalAgentTreeId(project.key, agent.id),
        kind: 'terminal-agent',
        project,
        agent,
        level: agentLevel,
        parentId,
        ...LEAF
      })
    }
  }
  for (const task of terminal.tasks) {
    rows.push({
      id: terminalTaskTreeId(project.key, task.id),
      kind: 'terminal-task',
      project,
      task,
      level,
      parentId: spaceId,
      ...LEAF
    })
  }
}
