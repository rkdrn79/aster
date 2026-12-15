import { useState } from 'react'
import { Check, Shuffle, Undo2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { RAISED_CARD } from './research-surface-classes'
import type {
  RebuttalArchivedGroup,
  RebuttalRegroup
} from '../../../../research-harness/research-rebuttal-regroup.mjs'
import { ResearchRebuttalRegroupChanges } from './ResearchRebuttalRegroupChanges'
import { historyTimeText } from './research-rebuttal-view'
import type { RebuttalActions } from './use-research-rebuttal-actions'

function idList(ids: readonly string[]): string {
  return ids.length > 1
    ? translate('research.rebuttal.regroup.listAnd', '{{head}} and {{last}}', {
        head: ids.slice(0, -1).join(', '),
        last: ids.at(-1) ?? ''
      })
    : (ids[0] ?? '')
}

/** One plain phrase per kind of change, e.g. "merged C2 into C1", in the UI language. */
function regroupSentence(summary: RebuttalRegroup['summary']): string {
  return [
    ...summary.merged.map((entry) =>
      entry.joined
        ? translate(
            'research.rebuttal.regroup.mergedJoined',
            'merged {{from}} into {{into}} (replies joined)',
            { from: idList(entry.from), into: entry.into }
          )
        : translate('research.rebuttal.regroup.merged', 'merged {{from}} into {{into}}', {
            from: idList(entry.from),
            into: entry.into
          })
    ),
    ...summary.split.map((entry) =>
      translate('research.rebuttal.regroup.split', 'split {{from}} into {{into}}', {
        from: entry.from,
        into: idList(entry.into)
      })
    ),
    ...summary.removed.map((id) =>
      translate('research.rebuttal.regroup.removed', 'removed {{id}} (its reply is archived)', {
        id
      })
    ),
    ...summary.moved.map((id) =>
      translate('research.rebuttal.regroup.movedConcerns', 'moved concerns of {{id}}', { id })
    )
  ].join('; ')
}

type Props = {
  record: RebuttalRegroup
  archive: readonly RebuttalArchivedGroup[]
  readOnly: boolean
  actions: Pick<
    RebuttalActions,
    'undoRegroup' | 'acceptRegroup' | 'forgetRegroup' | 'restoreArchivedGroup'
  >
}

/**
 * One regroup of concerns that touched written replies: a quiet notice with Undo once it is
 * applied, or a card to accept or discard while it waits (Ask first, or held while typing).
 */
export function ResearchRebuttalRegroupNotice({
  record,
  archive,
  readOnly,
  actions
}: Props): React.JSX.Element {
  const [open, setOpen] = useState(!record.applied)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sentence = regroupSentence(record.summary)

  async function run(task: () => Promise<string | null>): Promise<void> {
    setBusy(true)
    setError(await task())
    setBusy(false)
  }

  const changes = (
    <ResearchRebuttalRegroupChanges
      record={record}
      archive={archive}
      readOnly={readOnly}
      onRestore={(id) => void run(() => actions.restoreArchivedGroup(id))}
    />
  )

  if (!record.applied) {
    return (
      <section
        aria-label={translate('research.rebuttal.regroup.title', 'Regroup concerns')}
        className={cn(RAISED_CARD, 'space-y-3 p-3')}
      >
        <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <Shuffle className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="font-medium">
            {translate('research.rebuttal.regroup.title', 'Regroup concerns')}
          </span>
          <span className="min-w-0 text-muted-foreground">
            {record.heldWhileTyping
              ? `${translate('research.rebuttal.proposalCard.heldWhileTyping', 'written while you were typing')} · `
              : ''}
            {sentence}
            {record.request ? ` · ${record.request}` : ''}
          </span>
          <span className="ml-auto text-2xs text-muted-foreground">
            {historyTimeText(record.at)}
          </span>
        </header>
        {changes}
        {record.heldWhileTyping ? (
          <p className="text-2xs text-muted-foreground">
            {translate(
              'research.rebuttal.regroup.heldNote',
              'Nothing moved while you typed. Accepting applies it to the replies as they are now.'
            )}
          </p>
        ) : null}
        {readOnly ? null : (
          <div className="flex items-center justify-end gap-2">
            <Button
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => void run(() => actions.forgetRegroup(record.id))}
            >
              <X aria-hidden /> {translate('research.rebuttal.proposalCard.discard', 'Discard')}
            </Button>
            <Button
              size="xs"
              disabled={busy}
              onClick={() => void run(() => actions.acceptRegroup(record.id))}
            >
              <Check aria-hidden /> {translate('research.rebuttal.proposalCard.accept', 'Accept')}
            </Button>
          </div>
        )}
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </section>
    )
  }

  return (
    <div
      aria-label={translate('research.rebuttal.regroup.agentAria', 'Agent regroup')}
      className="space-y-2"
    >
      <div className="flex w-fit max-w-full flex-wrap items-center gap-x-0.5 gap-y-0.5 rounded-lg bg-foreground/4 py-0.5 pr-0.5 pl-3 text-2xs text-muted-foreground">
        <Shuffle className="mr-0.5 size-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate pr-1">
          {translate('research.rebuttal.regroup.agentDid', 'The agent {{what}}', {
            what: sentence
          })}
          {record.request ? ` · ${record.request}` : ''} · {historyTimeText(record.at)}
        </span>
        <Button size="xs" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open
            ? translate('research.rebuttal.agentEdit.hideChanges', 'Hide changes')
            : translate('research.rebuttal.agentEdit.showChanges', 'Show changes')}
        </Button>
        {readOnly ? null : (
          <>
            <Button
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={() => void run(() => actions.undoRegroup(record.id))}
            >
              <Undo2 aria-hidden /> {translate('research.rebuttal.agentEdit.undo', 'Undo')}
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={translate(
                'research.rebuttal.regroup.dismissAria',
                'Dismiss the regroup note'
              )}
              title={translate(
                'research.rebuttal.regroup.dismissTitle',
                'Keep the new groups and hide this note'
              )}
              disabled={busy}
              onClick={() => void run(() => actions.forgetRegroup(record.id))}
            >
              <X aria-hidden />
            </Button>
          </>
        )}
      </div>
      {open ? changes : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
