// The vocabulary of reviewed project memory (workstream O5). The decision reason codes follow
// oh-my-hermes memory governance (MIT, (c) 2026 oh-my-hermes contributors); the 14-day stale and
// 30-day archive steps follow Hermes Agent's curator lifecycle (MIT, (c) 2025 Nous Research).

export const MEMORY_SCHEMA = 'aster_memory_record/v1'

export const MEMORY_TYPES = ['claim', 'decision', 'lesson', 'dead-end', 'assumption', 'server-fact']
export const MEMORY_STATES = ['pending', 'approved', 'rejected', 'deferred']
export const MEMORY_SCOPE_KINDS = ['project', 'experiment', 'run', 'server']
export const MEMORY_SOURCE_KINDS = ['run', 'claim', 'chat', 'person']
export const MEMORY_RETENTIONS = ['short', 'durable']

/** Only these wait for the person; the others are admitted when they pass the refusals. */
export const HUMAN_GATED_TYPES = ['claim', 'decision']

/** The closed reasons a person picks when rejecting or deferring a candidate. */
export const MEMORY_DECISION_REASONS = [
  'duplicate',
  'incorrect_scope',
  'insufficient_evidence',
  'operator_request',
  'superseded',
  'run_not_verified'
]

/** Why a record left the active set, as written in its history file. */
export const MEMORY_RETIRED_REASONS = ['superseded', 'edited', 'retired', 'rejected', 'expired']

export const MAX_SUMMARY_CHARS = 280
export const MAX_TAGS = 8
export const MAX_TAG_CHARS = 32
export const MAX_NOTE_CHARS = 400

/** A short record not refreshed for this long reads as stale; for this long it is archived. */
export const MEMORY_STALE_AFTER_DAYS = 14
export const MEMORY_ARCHIVE_AFTER_DAYS = 30
export const DAY_MS = 24 * 60 * 60 * 1000

export function retentionFor(type) {
  return HUMAN_GATED_TYPES.includes(type) ? 'durable' : 'short'
}

export function isHumanGated(type) {
  return HUMAN_GATED_TYPES.includes(type)
}

/** The instant a record's age counts from: its approval, or the person's latest keep or edit. */
export function refreshedAtOf(record) {
  const stamp = Date.parse(record?.refreshedAt ?? record?.updatedAt ?? record?.createdAt ?? '')
  return Number.isFinite(stamp) ? stamp : 0
}

/**
 * `fresh`, `stale` (14 days) or `archived` (30 days) for a short, unpinned record. Durable and
 * pinned records never age, and a candidate has no lifecycle until it is approved.
 */
export function lifecycleOf(record, now = new Date()) {
  if (record?.state !== 'approved' || record.retention !== 'short' || record.pinned) {
    return 'fresh'
  }
  const age = now.getTime() - refreshedAtOf(record)
  if (age >= MEMORY_ARCHIVE_AFTER_DAYS * DAY_MS) {
    return 'archived'
  }
  return age >= MEMORY_STALE_AFTER_DAYS * DAY_MS ? 'stale' : 'fresh'
}

/** `kind:ref` or `project`, the form the CLI and the cards print. */
export function scopeLabel(scope) {
  return scope?.kind === 'project' || !scope?.ref ? 'project' : `${scope.kind}:${scope.ref}`
}
