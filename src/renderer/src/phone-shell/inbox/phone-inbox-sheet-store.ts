import { create } from 'zustand'
import type { PhoneInboxOpenTarget } from './phone-inbox-model'

/**
 * Which inbox item's decision sheet is open. `pending` holds a target (a tapped push, a Home row)
 * whose item the inbox has not listed yet; the sheet container opens it once the list has it, or
 * gives up after the list was read and it is not there.
 */
type PhoneInboxSheetState = {
  /** The open item: its server and `ResearchInboxItem.id`. */
  open: { hostId: string; itemId: string } | null
  pending: PhoneInboxOpenTarget | null
  openItem: (hostId: string, itemId: string) => void
  openTarget: (target: PhoneInboxOpenTarget) => void
  clearPending: () => void
  close: () => void
}

export const usePhoneInboxSheet = create<PhoneInboxSheetState>((set) => ({
  open: null,
  pending: null,
  openItem: (hostId, itemId) => set({ open: { hostId, itemId }, pending: null }),
  openTarget: (target) =>
    target.hostId && target.itemId
      ? set({ open: { hostId: target.hostId, itemId: target.itemId }, pending: null })
      : set({ pending: target }),
  clearPending: () => set({ pending: null }),
  close: () => set({ open: null })
}))
