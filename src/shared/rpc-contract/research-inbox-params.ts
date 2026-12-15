import { z } from 'zod'
import { researchExpectedHashSchema } from '../research/research-inbox'
import { WorktreeSelector } from './files-target-params'

// `researchInbox.*` (src/shared/research/research-inbox.ts): what waits on the person across the
// projects this host owns. The phone merges each paired host's list.

/** Every workspace this host shows when `worktree` is absent; else that one. A read. */
export const ResearchInboxListParams = z.object({
  worktree: z.string().min(1).max(4096).optional()
})

/**
 * Person-only. Hides one item until its record changes: the host keeps (`id`, `contentHash`), so a
 * rewritten record comes back. Dismissing decides nothing; the record stays as it is.
 */
export const ResearchInboxDismissParams = WorktreeSelector.extend({
  id: z.string().min(1).max(600),
  expectedHash: researchExpectedHashSchema
})
