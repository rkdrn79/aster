import type { PreloadApi } from '../../../../preload/api-types'
import {
  emptyResearchDocument,
  type ResearchDocument
} from '../../../../shared/research/research-records'
import { translate } from '@/i18n/i18n'

// The desktop keeps the research document (its Experiments) in its own app data, which a phone
// cannot reach. The phone builds a read-only copy from what the paired server's catalogs say
// (phone-research-records-bridge.ts), so the in-chat cards can find the Experiment a proposal
// belongs to. Saving is refused: an Experiment is created and edited on the desktop.

let current: ResearchDocument = emptyResearchDocument()
const listeners = new Set<(document: ResearchDocument) => void>()

/** Replaces the phone's copy and tells the pages that listen. */
export function setWebResearchDocument(document: ResearchDocument): void {
  current = document
  for (const listener of listeners) {
    listener(document)
  }
}

export function createWebResearchRecordsApi(): PreloadApi['researchRecords'] {
  return {
    read: () => Promise.resolve(current),
    save: () =>
      Promise.reject(
        new Error(
          translate(
            'web.researchRecords.readOnly',
            'Research records are read-only on the phone. Change them on the desktop.'
          )
        )
      ),
    onChanged: (callback) => {
      listeners.add(callback)
      return () => {
        listeners.delete(callback)
      }
    }
  }
}
