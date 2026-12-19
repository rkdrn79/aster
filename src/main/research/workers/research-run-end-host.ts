import { getRepoMainWorktreeId } from '../../../shared/worktree/id'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { resolveResearchProjectRoot } from '../research-project-files'
import { readResearchRunStates } from '../research-run-states'
import { createResearchRunEndPoll } from './research-run-end-poll'

// The manifest source of Run-end events on a real host: each visible project's Run states from its
// Run index, read once a minute (the way phone alerts read them), announcing a Run this process saw
// running that now reports an end. See research-run-end-poll.ts.

let poll: ReturnType<typeof createResearchRunEndPoll> | null = null

export function startResearchRunEndService(getRuntime: () => OrcaRuntimeService | null): void {
  if (poll) {
    return
  }
  poll = createResearchRunEndPoll({
    listWorktreeIds: () => (getRuntime()?.listVisibleRepos() ?? []).map(getRepoMainWorktreeId),
    readRuns: async (worktreeId) => {
      const runtime = getRuntime()
      if (!runtime) {
        return null
      }
      // Why a read that throws means "not a research project here": a workspace without `.aster/`
      // or one on another machine has nothing to watch.
      const root = await resolveResearchProjectRoot(runtime, `id:${worktreeId}`)
      return { project: root.path, runs: await readResearchRunStates(root) }
    }
  })
  poll.start()
}

/** Test seam. */
export function stopResearchRunEndServiceForTests(): void {
  poll?.stop()
  poll = null
}
