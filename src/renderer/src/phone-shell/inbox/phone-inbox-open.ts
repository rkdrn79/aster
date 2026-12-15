import { showPhoneTab } from '../phone-attention-open'
import type { PhoneInboxOpenTarget } from './phone-inbox-model'
import { usePhoneInboxSheet } from './phone-inbox-sheet-store'

/**
 * Takes the phone to an inbox item: the Inbox tab, then the item's decision sheet as soon as the
 * inbox lists it. A tapped push and a Home row both come through here. A target whose item is gone
 * leaves the person on the list.
 */
export function openPhoneInboxTarget(target: PhoneInboxOpenTarget): void {
  showPhoneTab('inbox')
  usePhoneInboxSheet.getState().openTarget(target)
}
