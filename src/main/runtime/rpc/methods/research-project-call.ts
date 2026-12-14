import type { RpcContext } from '../core'
import { requireResearchPerson } from '../../../research/research-person-caller'
import {
  resolveResearchProjectRoot,
  type ResearchProjectRoot
} from '../../../research/research-project-files'

/**
 * A record call on a workspace this host knows (`resolveResearchProjectRoot` refuses any other,
 * and paths outside it), through the same harness function the desktop's IPC calls. `person`
 * marks a decision: refused from this host's own CLI, where agents run (research-person-caller).
 */
export function onResearchProject<P, R>(
  who: 'anyone' | 'person',
  op: (root: ResearchProjectRoot, params: P) => Promise<R>
): (params: P & { worktree: string }, context: RpcContext) => Promise<R> {
  return async (params, context) => {
    if (who === 'person') {
      requireResearchPerson(context.caller)
    }
    return op(await resolveResearchProjectRoot(context.runtime, params.worktree), params)
  }
}
