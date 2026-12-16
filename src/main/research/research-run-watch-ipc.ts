import { ipcMain } from 'electron'
import { z } from 'zod'
import { relativePathInsideRoot } from '../../shared/cross-platform-path'
import type { ResearchRunWatchSummary } from '../../shared/research/research-run-agent-status'
import { listResearchRunWatches, wakeResearchWatches } from './research-run-agent-api'

const listInputSchema = z
  .object({
    /** Only watches on Runs inside this workspace folder. */
    workspacePath: z.string().min(1).max(4096).optional(),
    /** Only watches on this SSH target; null for this machine. */
    targetId: z.string().min(1).max(512).nullable().optional(),
    /** Include finished and cancelled watches from the last week. */
    all: z.boolean().optional(),
    /** Only watches that wake this chat (its session id). */
    owner: z.string().min(1).max(256).optional()
  })
  .optional()

const wakeInputSchema = z.object({
  /** A watch id, or a sweep id for all its members. */
  id: z.string().min(1).max(64).optional(),
  /** Every held event of every watch. */
  all: z.boolean().optional()
})

export type ResearchWatchesWakeInput = z.infer<typeof wakeInputSchema>

export type ResearchWatchesListInput = z.infer<typeof listInputSchema>

export async function listResearchWatchesForWorkspace(
  input: ResearchWatchesListInput
): Promise<ResearchRunWatchSummary[]> {
  const { watches } = await listResearchRunWatches({
    all: input?.all ?? false,
    owner: input?.owner
  })
  return watches.filter(
    (watch) =>
      (input?.targetId === undefined || watch.targetId === input.targetId) &&
      (!input?.workspacePath ||
        relativePathInsideRoot(input.workspacePath, watch.projectPath) !== null)
  )
}

/**
 * The Runs page shows who watches a Run and for what; agents create watches. `wake` sends the
 * agent the events Aster held after downtime (the in-chat card and `research watch wake`).
 */
export function registerResearchRunWatchIpcHandlers(): void {
  ipcMain.handle('researchWatches:list', (_event, input: unknown) =>
    listResearchWatchesForWorkspace(listInputSchema.parse(input))
  )
  ipcMain.handle('researchWatches:wake', (_event, input: unknown) =>
    wakeResearchWatches(wakeInputSchema.parse(input))
  )
}
