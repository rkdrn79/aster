import type { ResearchRunEndEvent } from '../../../shared/research/research-inbox'

// Organize (docs/ASTER-MAC-OFF.md D2): the deterministic Run summary, once per Run, when the Run
// ends, so an overnight Run has its summary with no Experiments page open. It records nobody's
// judgment (`organizeResearchHostRuns` only digests what the Run wrote).

const MAX_REMEMBERED = 1000

export function createResearchRunOrganizer(deps: {
  /** Organizes one Run of a workspace; throws when it cannot. */
  organize: (worktreeId: string, run: string) => Promise<unknown>
}): (event: ResearchRunEndEvent) => Promise<'organized' | 'skipped' | 'failed'> {
  const done = new Set<string>()
  // Why one at a time per project: the Run-end poll announces a sweep's ends in batches (60 a
  // minute at one Run a second), and organizing them all at once made each start cold, re-reading
  // every Run's files; in turn, each one reuses what the one before it just checked.
  const queues = new Map<string, Promise<unknown>>()
  const organizeInTurn = (project: string, task: () => Promise<unknown>): Promise<unknown> => {
    const turn = (queues.get(project) ?? Promise.resolve()).then(task)
    const settled = turn.catch(() => undefined)
    queues.set(project, settled)
    void settled.then(() => {
      if (queues.get(project) === settled) {
        queues.delete(project)
      }
    })
    return turn
  }
  return async (event) => {
    // Why a worktree: organizing reads the project through the workspace the host knows it by.
    const worktreeId = event.worktreeId
    if (worktreeId === null) {
      return 'skipped'
    }
    const key = `${event.project}\0${event.run}`
    if (done.has(key)) {
      return 'skipped'
    }
    done.add(key)
    while (done.size > MAX_REMEMBERED) {
      const oldest = done.values().next().value
      if (oldest === undefined) {
        break
      }
      done.delete(oldest)
    }
    try {
      await organizeInTurn(event.project, () => deps.organize(worktreeId, event.run))
      return 'organized'
    } catch (error) {
      // Why forget: a failed pass may be tried by the next end event for this Run.
      done.delete(key)
      console.warn('[research-organize] could not organize', event.run, error)
      return 'failed'
    }
  }
}
