import { FilePenLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ResearchEmptyState, ResearchPageBody } from './ResearchPageLayout'
import { translate } from '@/i18n/i18n'

/** A project whose main .tex is unset or missing: create one from the template or pick one. */
export function ResearchWritingSetup({
  missingPath,
  canCreate,
  creating,
  error,
  onCreate,
  onChoose
}: {
  /** The configured main file when it does not exist on disk. */
  missingPath: string | null
  canCreate: boolean
  creating: boolean
  error: string | null
  onCreate: () => void
  onChoose: () => void
}): React.JSX.Element {
  return (
    <ResearchPageBody>
      <ResearchEmptyState
        icon={FilePenLine}
        title={translate('research.writing.setup.title', 'Set up the manuscript')}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {canCreate ? (
              <Button size="sm" disabled={creating} onClick={onCreate}>
                {creating
                  ? translate('research.writing.setup.creating', 'Creating…')
                  : translate('research.writing.setup.create', 'Create manuscript')}
              </Button>
            ) : null}
            <Button size="sm" variant={canCreate ? 'outline' : 'default'} onClick={onChoose}>
              {translate('research.writing.setup.choose', 'Choose main .tex…')}
            </Button>
          </div>
        }
      >
        {missingPath
          ? translate(
              'research.writing.setup.missing',
              "{{path}} does not exist yet. Create it from a LaTeX template, or choose your paper's main .tex file.",
              { path: missingPath }
            )
          : translate(
              'research.writing.setup.chooseOrCreate',
              "Choose your paper's main .tex file, or create one from a LaTeX template."
            )}
      </ResearchEmptyState>
      {error ? (
        <p role="alert" className="mt-3 text-center text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </ResearchPageBody>
  )
}
