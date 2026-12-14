import { translate } from '@/i18n/i18n'
import {
  MEMORY_DECISION_REASONS,
  type ResearchMemoryReason,
  type ResearchMemoryRecord,
  type ResearchMemoryType
} from '../../../../shared/research/research-memory'

export const RESEARCH_MEMORY_REASONS: readonly ResearchMemoryReason[] = MEMORY_DECISION_REASONS

export function isMemoryReason(value: unknown): value is ResearchMemoryReason {
  return RESEARCH_MEMORY_REASONS.some((reason) => reason === value)
}

export function memoryTypeLabel(type: ResearchMemoryType): string {
  switch (type) {
    case 'claim':
      return translate('research.memory.type.claim', 'Claim')
    case 'decision':
      return translate('research.memory.type.decision', 'Decision')
    case 'lesson':
      return translate('research.memory.type.lesson', 'Lesson')
    case 'dead-end':
      return translate('research.memory.type.deadEnd', 'Dead end')
    case 'assumption':
      return translate('research.memory.type.assumption', 'Assumption')
    case 'server-fact':
      return translate('research.memory.type.serverFact', 'Server fact')
  }
}

export function memoryReasonLabel(reason: ResearchMemoryReason): string {
  switch (reason) {
    case 'duplicate':
      return translate('research.memory.reason.duplicate', 'Already remembered')
    case 'incorrect_scope':
      return translate('research.memory.reason.incorrectScope', 'Wrong scope')
    case 'insufficient_evidence':
      return translate('research.memory.reason.insufficientEvidence', 'Not enough evidence')
    case 'operator_request':
      return translate('research.memory.reason.operatorRequest', 'I would rather not keep it')
    case 'superseded':
      return translate('research.memory.reason.superseded', 'Replaced by something newer')
    case 'run_not_verified':
      return translate('research.memory.reason.runNotVerified', 'The Run is not verified')
  }
}

export function memoryScopeLabel(scope: ResearchMemoryRecord['scope']): string {
  switch (scope.kind) {
    case 'project':
      return translate('research.memory.scope.project', 'Whole project')
    case 'experiment':
      return translate('research.memory.scope.experiment', 'Experiment {{name}}', {
        name: scope.ref ?? ''
      })
    case 'run':
      return translate('research.memory.scope.run', 'Run {{name}}', { name: scope.ref ?? '' })
    case 'server':
      return translate('research.memory.scope.server', 'Server {{name}}', { name: scope.ref ?? '' })
  }
}

export function memorySourceLabel(source: ResearchMemoryRecord['source']): string {
  switch (source.kind) {
    case 'run':
      return translate('research.memory.source.run', 'From Run {{ref}}', { ref: source.ref ?? '' })
    case 'claim':
      return translate('research.memory.source.claim', 'From claim {{ref}}', {
        ref: source.ref ?? ''
      })
    case 'person':
      return translate('research.memory.source.person', 'From {{ref}}', { ref: source.ref ?? '' })
    case 'chat':
      return translate('research.memory.source.chat', 'From a chat')
  }
}

export function memoryRetentionLabel(record: ResearchMemoryRecord): string {
  return record.retention === 'short'
    ? translate('research.memory.retention.short', 'Short-lived: stale after 14 days')
    : translate('research.memory.retention.durable', 'Kept until replaced')
}

export function memoryRetiredLabel(record: ResearchMemoryRecord): string {
  switch (record.retired?.reason) {
    case 'superseded':
      return translate('research.memory.retired.superseded', 'Replaced by {{id}}', {
        id: record.supersededBy ?? ''
      })
    case 'edited':
      return translate('research.memory.retired.edited', 'Earlier wording')
    case 'rejected':
      return translate('research.memory.retired.rejected', 'Rejected')
    case 'expired':
      return translate('research.memory.retired.expired', 'Expired')
    case 'retired':
    case undefined:
      return translate('research.memory.retired.retired', 'Retired')
  }
}

export function memoryReceiptText(
  record: Pick<ResearchMemoryRecord, 'summary'>,
  decision: 'approved' | 'rejected' | 'deferred'
): string {
  const summary = record.summary.length > 80 ? `${record.summary.slice(0, 79)}…` : record.summary
  switch (decision) {
    case 'approved':
      return translate('research.chatCards.memory.approved', 'Remembered “{{summary}}”', {
        summary
      })
    case 'rejected':
      return translate('research.chatCards.memory.rejected', 'Did not remember “{{summary}}”', {
        summary
      })
    case 'deferred':
      return translate('research.chatCards.memory.deferred', 'Left “{{summary}}” for later', {
        summary
      })
  }
}
