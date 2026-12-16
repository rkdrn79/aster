import { translate } from '@/i18n/i18n'
import {
  RESEARCH_GPU_HELD_METHODS,
  RESEARCH_INBOX_METHODS,
  type ResearchInboxItem
} from '../../../../shared/research/research-inbox'
import type { ResearchMemoryReason } from '../../../../shared/research/research-memory'
import type { ResearchPlanApproveInput } from '../../../../shared/research/research-plans'
import {
  isHostUnreachableError,
  isMethodMissingError,
  isStaleDecisionError,
  type PhoneInboxHostApi
} from './phone-inbox-host-api'
import type { PhoneInboxEntry } from './phone-inbox-model'

/** What the person chose on a decision sheet. One shape per kind of item. */
export type PhoneInboxAction =
  | { type: 'proposal'; decision: 'approved' | 'rejected'; note: string | null }
  | { type: 'plan-approve'; input: Omit<ResearchPlanApproveInput, 'revision'> }
  | {
      type: 'memory'
      decision: 'approved' | 'rejected' | 'deferred'
      reason: ResearchMemoryReason | null
    }
  | { type: 'graph-node'; decision: 'approved' | 'rejected'; note: string | null }
  | { type: 'claim-refresh' }
  | { type: 'skeleton-confirm' }
  | { type: 'watch-wake' }
  | { type: 'watch-reopen' }
  | { type: 'held-release' }
  | { type: 'held-cancel' }
  | { type: 'dismiss' }

/** One call on the item's server: the method and exactly the params it takes. */
export type PhoneInboxRequest = { method: string; params: Record<string, unknown> }

const selector = (item: ResearchInboxItem): string => `id:${item.worktreeId}`

/**
 * The server call for an action, bound to the record as the phone listed it (`expectedHash` is
 * the item's `contentHash`, echoed and never computed). Null when the action does not fit the
 * item, so a stale sheet can never send a decision meant for another kind.
 */
export function phoneInboxRequest(
  item: ResearchInboxItem,
  action: PhoneInboxAction
): PhoneInboxRequest | null {
  const expectedHash = item.contentHash
  switch (action.type) {
    case 'proposal':
      return item.kind === 'proposal' || item.kind === 'placement' || item.kind === 'mirror'
        ? {
            method: item.decideMethod,
            params: {
              worktree: selector(item),
              experiment: item.ref.experiment,
              id: item.ref.proposal,
              decision: action.decision,
              note: action.note?.trim() || null,
              expectedHash
            }
          }
        : null
    case 'plan-approve':
      // Why no expectedHash: a plan is bound by the revision the person read (`ref.revision`).
      return item.kind === 'plan'
        ? {
            method: item.decideMethod,
            params: {
              worktree: selector(item),
              plan: item.ref.plan,
              revision: item.ref.revision,
              ...action.input
            }
          }
        : null
    case 'memory':
      return item.kind === 'memory'
        ? {
            method: item.decideMethod,
            params: {
              worktree: selector(item),
              id: item.ref.memory,
              decision: action.decision,
              reason: action.reason,
              note: null,
              expectedHash
            }
          }
        : null
    case 'graph-node':
      return item.kind === 'graph-node'
        ? {
            method: item.decideMethod,
            params: {
              worktree: selector(item),
              id: item.ref.graph,
              node: item.ref.node,
              decision: action.decision,
              note: action.note?.trim() || null,
              expectedHash
            }
          }
        : null
    case 'claim-refresh':
      return item.kind === 'claim-mismatch'
        ? {
            method: item.decideMethod,
            params: { worktree: selector(item), claim: item.ref.claim, expectedHash }
          }
        : null
    case 'skeleton-confirm':
      return item.kind === 'skeleton'
        ? {
            method: item.decideMethod,
            params: { worktree: selector(item), section: item.ref.section, expectedHash }
          }
        : null
    case 'watch-wake':
      return item.kind === 'watch-failure'
        ? { method: item.decideMethod, params: { id: item.ref.watch } }
        : null
    case 'watch-reopen':
      return item.kind === 'watch-parked'
        ? {
            method: item.decideMethod,
            params: {
              worktree: selector(item),
              owner: item.ref.owner,
              action: 'reopen',
              expectedHash
            }
          }
        : null
    case 'held-release':
      return item.kind === 'held-job'
        ? {
            method: RESEARCH_GPU_HELD_METHODS.release,
            params: { jobId: item.ref.jobId, expectedHash }
          }
        : null
    case 'held-cancel':
      return item.kind === 'held-job'
        ? {
            method: RESEARCH_GPU_HELD_METHODS.cancelHeld,
            params: { jobId: item.ref.jobId, expectedHash }
          }
        : null
    case 'dismiss':
      return {
        method: RESEARCH_INBOX_METHODS.dismiss,
        params: { worktree: selector(item), id: item.id, expectedHash }
      }
  }
}

/**
 * How a call ended. `stale`: the record changed after the phone listed it, nothing was recorded,
 * and the sheet reloads. `unreachable`: the server never saw it. `old-server`: it predates the
 * method.
 */
export type PhoneInboxOutcome =
  | { status: 'done'; result: unknown }
  | { status: 'stale' }
  | { status: 'unreachable' }
  | { status: 'old-server' }
  | { status: 'refused'; message: string }

/** Makes the call for `action` on the item's server and sorts its failure into one of the outcomes. */
export async function sendPhoneInboxAction(
  api: PhoneInboxHostApi,
  entry: PhoneInboxEntry,
  action: PhoneInboxAction
): Promise<PhoneInboxOutcome> {
  const request = phoneInboxRequest(entry.item, action)
  if (!request) {
    return {
      status: 'refused',
      message: translate('web.phoneInbox.mismatch', 'This answer does not fit this item.')
    }
  }
  try {
    return { status: 'done', result: await api.call(entry.hostId, request.method, request.params) }
  } catch (cause) {
    if (isStaleDecisionError(cause)) {
      return { status: 'stale' }
    }
    if (isHostUnreachableError(cause)) {
      return { status: 'unreachable' }
    }
    if (isMethodMissingError(cause)) {
      return { status: 'old-server' }
    }
    return { status: 'refused', message: cause instanceof Error ? cause.message : String(cause) }
  }
}
