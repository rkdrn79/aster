import {
  emptyResearchRunWatchDocument,
  researchRunWatchDocumentSchema,
  type ResearchRunWatchDocument
} from '../../shared/research/research-run-watch'
import { createResearchJsonDocumentStore } from './research-json-document-store'
import { cancelDuplicateActiveWatches } from './research-watch-duplicate-cleanup'
import { parkClosedOwnerWatchFailures } from './research-watch-parked-migration'

const watchStore = createResearchJsonDocumentStore({
  fileName: 'run-watches.json',
  schema: researchRunWatchDocumentSchema,
  empty: emptyResearchRunWatchDocument,
  label: 'Research Run watches'
})

let migrated: Promise<void> | null = null

/** What every load fixes in a file older builds wrote; `changes` 0 when it needs nothing. */
function migrateLoaded(
  document: ResearchRunWatchDocument,
  now: Date
): { document: ResearchRunWatchDocument; changes: number } {
  const parked = parkClosedOwnerWatchFailures(document, now)
  const deduped = cancelDuplicateActiveWatches(parked.document, now)
  return { document: deduped.document, changes: parked.parked + deduped.cancelled }
}

/**
 * Once per process, before the first read or write: wake-ups an older build gave up on because
 * their chat's tab was closed become parked, so the person can still send them, and duplicate
 * active watches an older build let a chat make are cancelled. A file that cannot be read is
 * left for the read itself to report.
 */
function migrateOnce(): Promise<void> {
  migrated ??= (async () => {
    try {
      const now = new Date()
      if (migrateLoaded(await watchStore.read(), now).changes > 0) {
        await watchStore.update((current) => migrateLoaded(current, now).document)
      }
    } catch (error) {
      console.warn('[research-watch] could not recover wake-ups of closed chats', error)
    }
  })()
  return migrated
}

export async function readResearchRunWatches(): Promise<ResearchRunWatchDocument> {
  await migrateOnce()
  return watchStore.read()
}

export async function updateResearchRunWatches(
  mutate: (
    current: ResearchRunWatchDocument
  ) => ResearchRunWatchDocument | Promise<ResearchRunWatchDocument>
): Promise<ResearchRunWatchDocument> {
  await migrateOnce()
  return watchStore.update(mutate)
}
