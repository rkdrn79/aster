import type { ResearchInboxItemKind } from '../../../../../shared/research/research-inbox'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { PhoneInboxProposalSheet } from './proposal'
import { PhoneInboxPlacementSheet } from './placement'
import { PhoneInboxMirrorSheet } from './mirror'
import { PhoneInboxPlanSheet } from './plan'
import { PhoneInboxMemorySheet } from './memory'
import { PhoneInboxGraphNodeSheet } from './graph-node'
import { PhoneInboxGraphStuckSheet } from './graph-stuck'
import { PhoneInboxClaimMismatchSheet } from './claim-mismatch'
import { PhoneInboxClaimUnbackedSheet } from './claim-unbacked'
import { PhoneInboxSkeletonSheet } from './skeleton'
import { PhoneInboxWatchFailureSheet } from './watch-failure'
import { PhoneInboxWatchParkedSheet } from './watch-parked'
import { PhoneInboxEscalationSheet } from './escalation'
import { PhoneInboxHeldJobSheet } from './held-job'
import { PhoneInboxRemoteRunPausedSheet } from './remote-run-paused'

const BODIES: Record<ResearchInboxItemKind, (props: PhoneInboxBodyProps) => React.JSX.Element> = {
  proposal: PhoneInboxProposalSheet,
  placement: PhoneInboxPlacementSheet,
  mirror: PhoneInboxMirrorSheet,
  plan: PhoneInboxPlanSheet,
  memory: PhoneInboxMemorySheet,
  'graph-node': PhoneInboxGraphNodeSheet,
  'graph-stuck': PhoneInboxGraphStuckSheet,
  'claim-mismatch': PhoneInboxClaimMismatchSheet,
  'claim-unbacked': PhoneInboxClaimUnbackedSheet,
  skeleton: PhoneInboxSkeletonSheet,
  'watch-failure': PhoneInboxWatchFailureSheet,
  'watch-parked': PhoneInboxWatchParkedSheet,
  escalation: PhoneInboxEscalationSheet,
  'held-job': PhoneInboxHeldJobSheet,
  'remote-run-paused': PhoneInboxRemoteRunPausedSheet
}

/** The body of the decision sheet for the item's kind. */
export function PhoneInboxSheetBody(props: PhoneInboxBodyProps): React.JSX.Element {
  const Body = BODIES[props.entry.item.kind]
  return <Body {...props} />
}
