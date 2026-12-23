import type {
  RuntimeMobileSessionTabCloseResult,
  RuntimeMobileSessionTabsSnapshot
} from '../../shared/runtime-types'
import type { ClientSessionTabSelectionStore } from './client-session-tab-selection'

// Why: a selection tombstone (ClientSessionTabSelectionStore.forgetTabs) is not a
// hint — it filters the tab out of every snapshot published to that client, and
// only activating the tab clears it. So it is a claim that the host itself
// authoritatively retired the tab while its own published snapshot still lists
// it. Claiming that for a close the host merely asked someone else to perform
// would hide a still-live tab from a paired client with no recovery path.
// Hence the three outcome classes below, one constructor each.

// Why: declared, never assigned — the brand exists only in the type system, so
// no new field reaches mixed-version clients over the RPC wire.
declare const mobileSessionTabCloseOutcomeBrand: unique symbol

// Why: the required brand makes a bare `{ closed: true }` unassignable, forcing
// every close return site to name which outcome class it is.
export type MobileSessionTabCloseOutcome = RuntimeMobileSessionTabCloseResult & {
  readonly [mobileSessionTabCloseOutcomeBrand]: never
}

type MobileSessionTabCloseRefusalReason = NonNullable<
  RuntimeMobileSessionTabCloseResult['refusalReason']
>

// Why: the host tore the tab down (or verified its teardown) itself, so it may
// tombstone the client's selection. The tombstone is written here, not by the
// caller, so this outcome's name and its effect cannot drift apart.
// A chat tab is the exception once `listed` (the snapshot after the close) still
// carries it: the close retires a chat from the snapshot before it returns, so one
// listed again was published while the close ran (a reopen, or a create racing
// it). It is open on this host, and a tombstone would hide it with no way back.
export function committedMobileSessionTabClose(
  selections: Pick<ClientSessionTabSelectionStore, 'forgetTabs'>,
  worktreeId: string,
  closedTabIds: readonly string[],
  listed?: Pick<RuntimeMobileSessionTabsSnapshot, 'tabs'>
): MobileSessionTabCloseOutcome {
  const reopenedChatTabIds = new Set(
    (listed?.tabs ?? []).filter((tab) => tab.type === 'agent-session').map((tab) => tab.id)
  )
  selections.forgetTabs(
    worktreeId,
    closedTabIds.filter((tabId) => !reopenedChatTabIds.has(tabId))
  )
  return { closed: true } as MobileSessionTabCloseOutcome
}

// Why: the close was handed to the renderer over a fire-and-forget notifier that
// carries no acknowledgement. The renderer may legitimately decline it — an
// unresolvable worktree route, or a pinned-tab confirm the user cancels — so the
// host does not know the tab retired and must not tombstone it.
export function delegatedMobileSessionTabClose(): MobileSessionTabCloseOutcome {
  return { closed: true } as MobileSessionTabCloseOutcome
}

// Why: `snapshotRepublished` tells the client to restore its pruned mirror, so it
// is passed explicitly per site — some refusals deliberately skip the republish.
export function refusedMobileSessionTabClose(
  refusalReason: MobileSessionTabCloseRefusalReason,
  options: { snapshotRepublished?: boolean } = {}
): MobileSessionTabCloseOutcome {
  return {
    closed: true,
    refused: true,
    refusalReason,
    ...(options.snapshotRepublished ? { snapshotRepublished: true as const } : {})
  } as MobileSessionTabCloseOutcome
}
