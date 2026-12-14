export const MEMORY_SCHEMA: 'aster_memory_record/v1'
export const MEMORY_TYPES: readonly [
  'claim',
  'decision',
  'lesson',
  'dead-end',
  'assumption',
  'server-fact'
]
export const MEMORY_STATES: readonly ['pending', 'approved', 'rejected', 'deferred']
export const MEMORY_SCOPE_KINDS: readonly ['project', 'experiment', 'run', 'server']
export const MEMORY_SOURCE_KINDS: readonly ['run', 'claim', 'chat', 'person']
export const MEMORY_RETENTIONS: readonly ['short', 'durable']
export const HUMAN_GATED_TYPES: readonly ['claim', 'decision']
export const MEMORY_DECISION_REASONS: readonly [
  'duplicate',
  'incorrect_scope',
  'insufficient_evidence',
  'operator_request',
  'superseded',
  'run_not_verified'
]
export const MEMORY_RETIRED_REASONS: readonly [
  'superseded',
  'edited',
  'retired',
  'rejected',
  'expired'
]
export const MAX_SUMMARY_CHARS: 280
export const MEMORY_STALE_AFTER_DAYS: 14
export const MEMORY_ARCHIVE_AFTER_DAYS: 30
export function retentionFor(type: string): 'short' | 'durable'
export function isHumanGated(type: string): boolean
export function scopeLabel(scope: { kind?: string; ref?: string | null } | null | undefined): string
