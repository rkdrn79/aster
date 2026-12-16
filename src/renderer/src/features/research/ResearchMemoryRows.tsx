import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Archive, Check, Clipboard, FileText, Pencil, Pin, PinOff } from 'lucide-react'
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
  retireResearchMemory,
  undoResearchMemoryRetire
} from './research-memory-actions'
import { memoryRecordMarkdown } from './research-memory-copy'
import type { ResearchRecordsOwner } from './research-host-records'
import {
  isMemoryReason,
  memoryReasonLabel,
  memoryRetentionLabel,
  memoryRetiredLabel,
  RESEARCH_MEMORY_REASONS
} from './research-memory-labels'
import { ResearchMemoryFlags, ResearchMemoryMeta } from './research-memory-record-view'
import { RowContextMenu, RowMoreMenu, type RowAction } from './ResearchRowActionMenus'
import { researchRelativeTime } from './research-relative-time'
import { copyTextWithToast } from './research-save-to-computer'

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform)
const SAVE_CHORD = IS_MAC ? '⌘↵' : 'Ctrl+↵'
const TOAST_SUMMARY_CHARS = 60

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

/** The two copies every row offers: the words alone, or the record as Markdown. */
function copyActions(record: ResearchMemoryRecord): RowAction[] {
  return [
    {
      id: 'copy',
      label: translate('research.memory.copyText', 'Copy text'),
      icon: Clipboard,
      run: () => void copyTextWithToast(record.summary)
    },
    {
      id: 'copy-markdown',
      label: translate('research.memory.copyMarkdown', 'Copy as Markdown'),
      icon: FileText,
      run: () => void copyTextWithToast(memoryRecordMarkdown(record), 'Markdown')
    }
  ]
}

/** When a row last changed, with the exact time on hover; it sits left of the row's buttons. */
function RowTime({ text, at }: { text: string; at: string }): React.JSX.Element {
  const date = new Date(at)
  return (
    <span
      className="mr-auto min-w-0 truncate text-xs tabular-nums text-muted-foreground"
      title={Number.isNaN(date.getTime()) ? undefined : date.toLocaleString()}
    >
      {text}
    </span>
  )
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
  const decide = (
    decision: 'approved' | 'rejected' | 'deferred',
    why: Parameters<typeof decideResearchMemory>[3]
  ): void => void run(() => decideResearchMemory(owner, record, decision, why))
  const reasons = (decision: 'rejected' | 'deferred'): RowAction['choices'] =>
    RESEARCH_MEMORY_REASONS.map((why) => ({
      id: why,
      label: memoryReasonLabel(why),
      run: () => decide(decision, why)
    }))
  const actions: RowAction[] = [
    ...copyActions(record),
    {
      id: 'approve',
      label: translate('research.memory.approve', 'Approve'),
      icon: Check,
      disabled: busy,
      separatorBefore: true,
      run: () => decide('approved', null)
    },
    {
      id: 'defer',
      label: translate('research.memory.defer', 'Defer'),
      disabled: busy,
      choices: reasons('deferred')
    },
    {
      id: 'reject',
      label: translate('research.memory.reject', 'Reject'),
      disabled: busy,
      choices: reasons('rejected')
    }
  ]
  return (
    <RowContextMenu actions={actions}>
      <li className="space-y-1.5 py-3">
        <p className="text-[13px] leading-snug">{record.summary}</p>
        <ResearchMemoryMeta record={record} extra={deferredWhy} />
        {replaced ? (
          <p className="line-clamp-2 text-xs text-muted-foreground" title={replaced.summary}>
            {translate('research.chatCards.memory.replaces', 'Replaces: {{summary}}', {
              summary: replaced.summary
            })}
          </p>
        ) : null}
        <ResearchMemoryFlags record={record} />
        <div className="flex flex-wrap items-center gap-1">
          <RowTime
            at={record.createdAt}
            text={translate('research.memory.proposedAgo', 'Proposed {{ago}}', {
              ago: researchRelativeTime(record.createdAt)
            })}
          />
          <ResearchMemoryDecision busy={busy} onDecide={(decision, why) => decide(decision, why)} />
          <RowMoreMenu actions={actions} disabled={busy} />
        </div>
        <RowError error={error} />
      </li>
    </RowContextMenu>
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
  const box = useRef<HTMLTextAreaElement>(null)
  const changed = text.trim() !== record.summary && text.trim().length > 0
  useEffect(() => {
    // Why: the person pressed Edit to type; the caret goes to the end of the words.
    const field = box.current
    field?.focus()
    field?.setSelectionRange(field.value.length, field.value.length)
  }, [])
  function save(): void {
    if (changed && !busy) {
      void run(() => editResearchMemory(owner, record.id, { summary: text.trim() })).then(
        (ok) => ok && onDone()
      )
    }
  }
  return (
    <div className="space-y-1.5">
      <Textarea
        ref={box}
        value={text}
        maxLength={MAX_SUMMARY_CHARS}
        rows={3}
        aria-label={translate('research.memory.editLabel', 'Summary')}
        onChange={(event) => setText(event.target.value.replace(/\s*\n\s*/g, ' '))}
        onKeyDown={(event) => {
          // Why: Esc and Enter while an input method is composing belong to the composition.
          if (event.nativeEvent.isComposing) {
            return
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            onDone()
          } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            save()
          }
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs tabular-nums text-muted-foreground">
          {text.length}/{MAX_SUMMARY_CHARS}
        </span>
        <div className="flex items-center gap-1">
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            title={translate('research.memory.cancelHint', 'Cancel (Esc)')}
            onClick={onDone}
          >
            {translate('research.memory.cancel', 'Cancel')}
          </Button>
          <Button
            size="xs"
            disabled={busy || !changed}
            title={translate('research.memory.saveHint', 'Save ({{keys}})', { keys: SAVE_CHORD })}
            onClick={save}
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
  const since = record.decision?.at ?? record.updatedAt
  const keep = (): void => void run(() => editResearchMemory(owner, record.id, { keep: true }))
  const pin = (): void =>
    void run(() => editResearchMemory(owner, record.id, { pinned: !record.pinned }))
  function retire(): void {
    const summary =
      record.summary.length > TOAST_SUMMARY_CHARS
        ? `${record.summary.slice(0, TOAST_SUMMARY_CHARS - 1)}…`
        : record.summary
    void run(() => retireResearchMemory(owner, record.id)).then((ok) => {
      if (ok) {
        toast(
          translate('research.memory.retiredToast', 'Retired “{{summary}}”. It stays in History.', {
            summary
          }),
          {
            action: {
              label: translate('research.memory.undo', 'Undo'),
              onClick: () => void undoResearchMemoryRetire(owner, record.id, summary)
            }
          }
        )
      }
    })
  }
  const actions: RowAction[] = [
    ...copyActions(record),
    ...(stale
      ? [
          {
            id: 'keep',
            label: translate('research.memory.keep', 'Keep'),
            icon: Check,
            disabled: busy,
            separatorBefore: true,
            run: keep
          }
        ]
      : []),
    {
      id: 'pin',
      label: record.pinned
        ? translate('research.memory.unpin', 'Unpin')
        : translate('research.memory.pin', 'Pin'),
      icon: record.pinned ? PinOff : Pin,
      disabled: busy,
      separatorBefore: !stale,
      run: pin
    },
    {
      id: 'edit',
      label: translate('research.memory.edit', 'Edit'),
      icon: Pencil,
      disabled: busy || editing,
      run: () => setEditing(true)
    },
    {
      id: 'retire',
      label: translate('research.memory.retire', 'Retire'),
      icon: Archive,
      disabled: busy,
      separatorBefore: true,
      run: retire
    }
  ]
  return (
    <RowContextMenu actions={actions}>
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
          <RowTime
            at={since}
            text={translate('research.memory.rememberedAgo', 'Remembered {{ago}}', {
              ago: researchRelativeTime(since)
            })}
          />
          {stale ? (
            <Button size="xs" variant="ghost" disabled={busy} onClick={keep}>
              {translate('research.memory.keep', 'Keep')}
            </Button>
          ) : null}
          <Button
            size="xs"
            variant="ghost"
            disabled={busy}
            aria-pressed={record.pinned}
            onClick={pin}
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
          <Button size="xs" variant="ghost" disabled={busy} onClick={retire}>
            {translate('research.memory.retire', 'Retire')}
          </Button>
          <RowMoreMenu actions={actions} disabled={busy} />
        </div>
        <RowError error={error} />
      </li>
    </RowContextMenu>
  )
}

/** A record that left the active set: what it said and why it is no longer recalled. */
export function HistoryMemoryRow({ record }: { record: ResearchMemoryRecord }): React.JSX.Element {
  const left = record.retired?.at ?? record.updatedAt
  const actions = copyActions(record)
  return (
    <RowContextMenu actions={actions}>
      <li className="space-y-1 py-2.5">
        <p className="text-[13px] leading-snug text-muted-foreground">{record.summary}</p>
        <div className="flex items-center gap-1">
          <ResearchMemoryMeta
            record={record}
            extra={`${memoryRetiredLabel(record)} · r${record.revision} · ${researchRelativeTime(left)}`}
          />
          <span className="ml-auto shrink-0">
            <RowMoreMenu actions={actions} />
          </span>
        </div>
      </li>
    </RowContextMenu>
  )
}
