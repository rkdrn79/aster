import { useState } from 'react'
import { CheckCheck, FilePenLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import type { RebuttalPaperChange } from '../../../../research-harness/research-rebuttal-records.mjs'
import { cn } from '@/lib/utils'
import { NOTICE_CARD } from './research-surface-classes'

/**
 * Pending manuscript changes, applied together in one click. They still wait for the person:
 * an approved change edits the paper file itself, which has no version to undo to here.
 */
export function ResearchRebuttalPaperChangesBar({
  changes,
  readOnly,
  onApplyAll
}: {
  changes: readonly RebuttalPaperChange[]
  readOnly: boolean
  /** Resolves to an error message, or null once every change is applied. */
  onApplyAll: (ids: readonly string[]) => Promise<string | null>
}): React.JSX.Element | null {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pending = changes.filter((change) => change.status === 'pending')
  if (!pending.length) {
    return null
  }
  const files = [...new Set(pending.map((change) => change.file))].join(', ')
  return (
    <section
      aria-label={translate('research.rebuttal.paperBar.ariaLabel', 'Paper changes waiting')}
      className={cn(
        NOTICE_CARD,
        'flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 py-1 pr-1 pl-3 text-xs'
      )}
    >
      <FilePenLine className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">
          {translate('research.rebuttal.paperBar.waiting', '{{count}} paper changes waiting', {
            count: pending.length,
            defaultValue_one: '{{count}} paper change waiting'
          })}
        </span>
        <span className="text-muted-foreground">
          {' '}
          · {files} ·{' '}
          {translate('research.rebuttal.paperBar.eachUnder', 'each shown under its reply')}
        </span>
      </span>
      {readOnly ? null : (
        <Button
          size="xs"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void onApplyAll(pending.map((change) => change.id)).then((failure) => {
              setError(failure)
              setBusy(false)
            })
          }}
        >
          <CheckCheck aria-hidden />{' '}
          {translate('research.rebuttal.paperBar.applyAll', 'Apply all {{count}}', {
            count: pending.length
          })}
        </Button>
      )}
      {error ? (
        <p role="alert" className="w-full text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  )
}
