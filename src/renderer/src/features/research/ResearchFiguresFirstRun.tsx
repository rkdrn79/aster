import { Plus, Shapes } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { ResearchEmptyState } from './ResearchPageLayout'
import type { NewFigureDraft } from './ResearchFigureNewDialog'

/** The names are file names, so they stay English; the description is what the agent is asked. */
function figureExamples(): readonly { name: string; description: string }[] {
  return [
    {
      name: 'Method overview',
      description: translate(
        'research.figures.firstRun.example.method',
        'A student and an EMA teacher seeing two views of an image patch grid, meeting at a red loss'
      )
    },
    {
      name: 'Architecture',
      description: translate(
        'research.figures.firstRun.example.architecture',
        'Encoder → latent → decoder, with the latent drawn as a small token grid'
      )
    },
    {
      name: 'Pipeline',
      description: translate(
        'research.figures.firstRun.example.pipeline',
        'Data, pretraining, fine-tuning and evaluation as four steps left to right'
      )
    }
  ]
}

/** The Figures page before the first figure: one way in, and what to ask for. */
export function ResearchFiguresFirstRun({
  onNew
}: {
  onNew: (draft: NewFigureDraft | null) => void
}): React.JSX.Element {
  return (
    // Why a container: the room it has, not the window, decides how much frame the empty state keeps.
    <div className="@container min-w-0">
      <ResearchEmptyState
        icon={Shapes}
        title={translate('research.figures.firstRun.title', 'Draw your first figure')}
        className="border-0 px-0 py-6 @sm:border @sm:px-6 @sm:py-12"
        action={
          <div className="flex min-w-0 flex-col items-center gap-4">
            <Button
              size="sm"
              aria-label={translate('research.figures.new', 'New figure')}
              onClick={() => onNew(null)}
            >
              <Plus aria-hidden /> {translate('research.figures.new', 'New figure')}
            </Button>
            <div className="flex max-w-md flex-col items-stretch gap-2">
              <p className="text-xs text-muted-foreground">
                {translate(
                  'research.figures.firstRun.describeHint',
                  'Or describe one, for example:'
                )}
              </p>
              {figureExamples().map((example) => (
                <button
                  key={example.name}
                  type="button"
                  aria-label={translate(
                    'research.figures.firstRun.describeLabel',
                    'Describe: {{description}}',
                    {
                      description: example.description
                    }
                  )}
                  className="rounded-md border border-border bg-background px-3 py-2 text-left text-xs text-foreground hover:bg-accent"
                  onClick={() =>
                    onNew({
                      start: 'describe',
                      name: example.name,
                      description: example.description
                    })
                  }
                >
                  “{example.description}”
                </button>
              ))}
            </div>
          </div>
        }
      >
        {translate(
          'research.figures.firstRun.body',
          'Each figure is an .excalidraw file kept with your project records; Use in paper puts its PDF next to the manuscript. You edit it by hand; the Figure agent draws into the same file.'
        )}
      </ResearchEmptyState>
    </div>
  )
}
