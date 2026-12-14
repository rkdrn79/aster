import { useState } from 'react'
import { Pin, PinOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { translate } from '@/i18n/i18n'
import {
  MAX_SUMMARY_CHARS,
  type ResearchMemoryRecord
} from '../../../../shared/research/research-memory'
import { ResearchMemoryDecision } from './ResearchMemoryDecision'
import {
  decideResearchMemory,
  editResearchMemory,
  retireResearchMemory
} from './research-memory-actions'
import type { ResearchRecordsOwner } from './research-host-records'
import {
  isMemoryReason,
  memoryReasonLabel,
  memoryRetentionLabel,
  memoryRetiredLabel
} from './research-memory-labels'
import { ResearchMemoryFlags, ResearchMemoryMeta } from './research-memory-record-view'

function useRowAction(): {
  busy: boolean
  error: string | null
  run: (action: () => Promise<string | null>) => Promise<boolean>
} {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(action: () => Promise<string | null>): Promise<boolean> {
    setBusy(true)
    setError(null)
    const failure = await action()
    setBusy(false)
    setError(failure)
    return failure === null
  }
  return { busy, error, run }
}

function RowError({ error }: { error: string | null }): React.JSX.Element | null {
  return error ? (
    <p role="alert" className="text-xs text-destructive">
      {error}
    </p>
  ) : null
}

/** A claim or decision waiting for the person; a deferred one says why it was put off. */
export function WaitingMemoryRow({
  record,
  replaced,
  owner
}: {
  record: ResearchMemoryRecord
  /** The approved record this one corrects, when it is still listed. */
  replaced: ResearchMemoryRecord | null
  owner: ResearchRecordsOwner
}): React.JSX.Element {
  const { busy, error, run } = useRowAction()
  const reason = record.decision?.reason
  const deferredWhy =
    record.state === 'deferred' && isMemoryReason(reason)
      ? translate('research.memory.deferredBecause', 'Deferred: {{reason}}', {
          reason: memoryReasonLabel(reason)
        })
      : null
  return (
    <li className="space-y-1.5 py-3">
      <p className="text-[13px] leading-snug">{record.summary}</p>
      <ResearchMemoryMeta record={record} extra={deferredWhy} />
      {replaced ? (
        <p className="line-clamp-2 text-xs text-muted-foreground">
          {translate('research.chatCards.memory.replaces', 'Replaces: {{summary}}', {
            summary: replaced.summary
          })}
        </p>
      ) : null}
      <ResearchMemoryFlags record={record} />
      <ResearchMemoryDecision
        busy={busy}
        onDecide={(decision, reason) =>
          void run(() => decideResearchMemory(owner, record, decision, reason))
        }
      />
      <RowError error={error} />
    </li>
  )
}

function EditSummary({
  record,
  owner,
  onDone
}: {
  record: ResearchMemoryRecord
  owner: ResearchRecordsOwner
  onDone: () => void
}): React.JSX.Element {
  const [text, setText] = useState(record.summary)
  const { busy, error, run } = useRowAction()
  const changed = text.trim() !== record.summary && text.trim().length > 0
  return (
    <div className="space-y-1.5">
      <Textarea
        value={text}
        maxLength={MAX_SUMMARY_CHARS}
        rows={3}
        aria-label={translate('research.memory.editLabel', 'Summary')}
        onChange={(event) => setText(event.target.value.replace(/\s*\n\s*/g, ' '))}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs tabular-nums text-muted-foreground">
          {text.length}/{MAX_SUMMARY_CHARS}
        </span>
        <div className="flex items-center gap-1">
          <Button size="xs" variant="ghost" disabled={busy} onClick={onDone}>
            {translate('research.memory.cancel', 'Cancel')}
          </Button>
          <Button
            size="xs"
            disabled={busy || !changed}
            onClick={() =>
              void run(() => editResearchMemory(owner, record.id, { summary: text.trim() })).then(
                (ok) => ok && onDone()
              )
            }
          >
            {translate('research.memory.save', 'Save')}
          </Button>
        </div>
      </div>
      <RowError error={error} />
    </div>
  )
}

/** An approved record: pin it, reword it, keep it from aging out, or retire it. */
export function RememberedMemoryRow({
  record,
  owner
}: {
  record: ResearchMemoryRecord
  owner: ResearchRecordsOwner
}): React.JSX.Element {
  const { busy, error, run } = useRowAction()
  const [editing, setEditing] = useState(false)
  const stale = record.lifecycle === 'stale'
  return (
    <li className="space-y-1.5 py-3">
      {editing ? (
        <EditSummary record={record} owner={owner} onDone={() => setEditing(false)} />
      ) : (
        <p className="text-[13px] leading-snug">{record.summary}</p>
      )}
      <ResearchMemoryMeta
        record={record}
        extra={
          record.pinned
            ? translate('research.memory.pinned', 'Pinned')
            : memoryRetentionLabel(record)
        }
      />
      {stale ? (
        <p className="text-xs text-status-warning">
          {translate(
            'research.memory.stale',
            'Not confirmed for 14 days. Keep it, or it is archived after 30.'
          )}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-1" aria-busy={busy}>
        {stale ? (
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => void run(() => editResearchMemory(owner, record.id, { keep: true }))}
          >
            {translate('research.memory.keep', 'Keep')}
          </Button>
        ) : null}
        <Button
          size="xs"
          variant="ghost"
          disabled={busy}
          onClick={() =>
            void run(() => editResearchMemory(owner, record.id, { pinned: !record.pinned }))
          }
        >
          {record.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
          {record.pinned
            ? translate('research.memory.unpin', 'Unpin')
            : translate('research.memory.pin', 'Pin')}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          disabled={busy || editing}
          onClick={() => setEditing(true)}
        >
          {translate('research.memory.edit', 'Edit')}
        </Button>
        <Button
          size="xs"
          variant="ghost"
          disabled={busy}
          onClick={() => void run(() => retireResearchMemory(owner, record.id))}
        >
          {translate('research.memory.retire', 'Retire')}
        </Button>
      </div>
      <RowError error={error} />
    </li>
  )
}

/** A record that left the active set: what it said and why it is no longer recalled. */
export function HistoryMemoryRow({ record }: { record: ResearchMemoryRecord }): React.JSX.Element {
  return (
    <li className="space-y-1 py-2.5">
      <p className="text-[13px] leading-snug text-muted-foreground">{record.summary}</p>
      <ResearchMemoryMeta
        record={record}
        extra={`${memoryRetiredLabel(record)} · r${record.revision}`}
      />
    </li>
  )
}
