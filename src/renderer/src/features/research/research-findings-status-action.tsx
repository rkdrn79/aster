import { useId, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { translate } from '@/i18n/i18n'
import type {
  ResearchFinding,
  ResearchFindingStatus
} from '../../../../shared/research/research-quality-findings'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { researchErrorText } from './research-error-text'
import { researchRecords } from './research-host-record-routes'

function actionLabel(status: ResearchFindingStatus): string | null {
  switch (status) {
    case 'accepted':
      return translate('research.notebook.finding.action.accept', 'Accept')
    case 'dismissed':
      return translate('research.notebook.needsYou.dismiss', 'Dismiss')
    case 'open':
      return translate('research.notebook.finding.action.reopen', 'Reopen')
    case 'resolved':
      return null
  }
}

/** Accept, Dismiss, or Reopen a finding as the user, with an optional note. */
export function ResearchFindingStatusAction({
  experiment,
  slug,
  finding,
  status,
  onChanged
}: {
  experiment: ExperimentRecord
  slug: string
  finding: ResearchFinding
  status: ResearchFindingStatus
  onChanged: () => Promise<void>
}): React.JSX.Element | null {
  const noteId = useId()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const label = actionLabel(status)
  if (!label) {
    return null
  }

  const submit = async (): Promise<void> => {
    setBusy(true)
    try {
      await researchRecords.findings.setStatus(experiment, {
        workspacePath: experiment.workspacePath,
        experiment: slug,
        id: finding.id,
        status,
        note: note.trim() || null
      })
      setOpen(false)
      setNote('')
      await onChanged()
    } catch (cause) {
      toast.error(
        translate(
          'research.notebook.finding.action.failed',
          "Couldn't update the finding. {{error}}",
          { error: researchErrorText(cause) }
        )
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setNote('')
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button size="xs" variant="ghost">
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <form
          className="space-y-2 p-3"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <Label htmlFor={noteId}>
            {translate('research.notebook.finding.action.note', 'Note (optional)')}
          </Label>
          <Input
            id={noteId}
            density="compact"
            autoFocus
            maxLength={2000}
            value={note}
            placeholder={
              status === 'dismissed'
                ? translate(
                    'research.notebook.finding.action.notePlaceholder',
                    'Why this is not a problem'
                  )
                : undefined
            }
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="flex justify-end gap-1">
            <Button type="button" size="xs" variant="ghost" onClick={() => setOpen(false)}>
              {translate('research.notebook.finding.action.cancel', 'Cancel')}
            </Button>
            <Button type="submit" size="xs" disabled={busy}>
              {label}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}
