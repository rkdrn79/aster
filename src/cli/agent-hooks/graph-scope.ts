import { isAbsolute, join, relative, sep } from 'node:path'
import { pathInScope } from '../../research-harness/research-graph-dag-core.mjs'
import {
  parseResearchGraphScopeFile,
  RESEARCH_GRAPH_SCOPES_SEGMENTS,
  researchGraphScopeFileName,
  type ResearchGraphScopeFile
} from '../../shared/research/research-graph-scope-file'
import type { AgentHookContext, HookInput } from './hook-types'
import { absolutePath, bashCommand, toolFilePath, toolName, WRITE_TOOLS } from './tool-targets'
import { readString } from './hook-types'

// The research graph's write-scope guard: while a graph node's worker runs, its chat may write only
// inside the node's `writeScope` (and its own handoff file). The host that started the worker left
// the scope in `<userData>/research/graph-scopes/<session>.json`; a chat with no such file is not a
// graph worker and is never checked. Paths outside the project (temporary files) are not graph
// files and pass.

export const GRAPH_NODE_SCOPE_CHECK = 'graph-node-scope'
const MAX_SCOPE_FILE_BYTES = 64 * 1024

function unquote(word: string): string {
  return word.replace(/^(["'])(.*)\1$/, '$2')
}

/** Files a shell command writes through `>`, `>>` or `tee`; other writers are left to the scope. */
export function bashWriteTargets(command: string): string[] {
  const targets: string[] = []
  for (const match of command.matchAll(
    /(?:^|[^<>&\d])\d?>>?(?!&)\s*("[^"]+"|'[^']+'|[^\s;&|<>()]+)/g
  )) {
    targets.push(unquote(match[1]))
  }
  for (const match of command.matchAll(
    /(?:^|[\s|;&(])tee((?:\s+-[A-Za-z-]+)*)((?:\s+(?:"[^"]+"|'[^']+'|[^\s;&|<>()-][^\s;&|<>()]*))+)/g
  )) {
    for (const word of match[2].trim().matchAll(/"[^"]+"|'[^']+'|\S+/g)) {
      targets.push(unquote(word[0]))
    }
  }
  return targets.filter((target) => target !== '/dev/null' && !target.startsWith('/dev/fd/'))
}

/** The absolute paths a tool call would write. */
export function writeTargets(input: HookInput): string[] {
  const name = toolName(input)
  if (WRITE_TOOLS.has(name)) {
    const target = toolFilePath(input)
    return target ? [target] : []
  }
  const command = bashCommand(input)
  if (command === undefined) {
    return []
  }
  const cwd = readString(input.cwd)
  return bashWriteTargets(command).map((target) => absolutePath(target, cwd))
}

/**
 * The first path this call writes outside the running graph node's scope, or null when the chat is
 * no graph worker, or every path is allowed. Fails open: an unreadable scope file checks nothing.
 */
export function graphScopeViolation(
  input: HookInput,
  ctx: Pick<AgentHookContext, 'env' | 'services'>
): string | null {
  const sessionId = ctx.env.ORCA_AGENT_SESSION_ID
  const userData = ctx.env.ORCA_USER_DATA_PATH
  if (!sessionId || !userData) {
    return null
  }
  const text = ctx.services.readText(
    join(userData, ...RESEARCH_GRAPH_SCOPES_SEGMENTS, researchGraphScopeFileName(sessionId)),
    MAX_SCOPE_FILE_BYTES
  )
  let scope: ResearchGraphScopeFile | null = null
  try {
    scope = text ? parseResearchGraphScopeFile(JSON.parse(text)) : null
  } catch {
    scope = null
  }
  if (!scope) {
    return null
  }
  for (const target of writeTargets(input)) {
    if (target === scope.handoff) {
      continue
    }
    const inside = relative(scope.project, target)
    if (!inside || inside.startsWith('..') || isAbsolute(inside)) {
      continue
    }
    if (!pathInScope(inside.split(sep).join('/'), scope.writeScope)) {
      return target
    }
  }
  return null
}
