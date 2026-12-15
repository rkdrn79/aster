import { getRepoMainWorktreeId } from '../../../shared/worktree/id'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { resolveResearchProjectRoot } from '../research-project-files'
import { readResearchProject } from '../research-project-overview'
import { createResearchRunEndPoll } from './research-run-end-poll'

// The manifest source of Run-end events on a real host: each visible project's `.aster/` overview,
// read once a minute (the way phone alerts read it), announcing a Run this process saw running that
// now reports an end. See research-run-end-poll.ts.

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
      const overview = await readResearchProject(root)
      return {
        project: root.path,
        runs: overview.experiments.flatMap((experiment) =>
          experiment.runs.map((run) => ({
            experiment: experiment.slug,
            run: run.id,
            state: run.state,
            finishedAt: run.finishedAt
          }))
        )
      }
    }
  })
  poll.start()
}

/** Test seam. */
export function stopResearchRunEndServiceForTests(): void {
  poll?.stop()
  poll = null
}
