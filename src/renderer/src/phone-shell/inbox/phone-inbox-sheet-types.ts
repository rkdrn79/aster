import type { PhoneInboxHostApi } from './phone-inbox-host-api'
import type { PhoneInboxEntry } from './phone-inbox-model'
import type { PhoneInboxDecision } from './use-phone-inbox-decision'

/** What every kind's sheet body receives from the sheet container. */
export type PhoneInboxBodyProps = {
  entry: PhoneInboxEntry
  decision: PhoneInboxDecision
  /** Set by tests and the e2e; the shell leaves it out and the installed paired servers answer. */
  api?: PhoneInboxHostApi
}
