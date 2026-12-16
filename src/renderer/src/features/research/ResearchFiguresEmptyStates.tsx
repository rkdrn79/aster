import { Shapes, WifiOff } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { ResearchEmptyState, ResearchPageBody, ResearchPageHeader } from './ResearchPageLayout'
import { ResearchFiguresFirstRun } from './ResearchFiguresFirstRun'

/**
 * The Figures body with nothing picked: a quiet "Server not connected" when the server is down
 * and left no list, the loading line, else the first-run page.
 */
export function ResearchFiguresStartBody({
  offline,
  loading,
  onNew
}: {
  offline: boolean
  loading: boolean
  onNew: React.ComponentProps<typeof ResearchFiguresFirstRun>['onNew']
}): React.JSX.Element {
  return (
    <ResearchPageBody>
      {offline ? (
        <ResearchEmptyState
          icon={WifiOff}
          title={translate('research.hostRecords.offline', 'Server not connected')}
        >
          {translate(
            'research.figures.offlineBody',
            'Figures load again once the server reconnects.'
          )}
        </ResearchEmptyState>
      ) : loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          {translate('research.figures.loading', 'Loading figures…')}
        </p>
      ) : (
        <ResearchFiguresFirstRun onNew={onNew} />
      )}
    </ResearchPageBody>
  )
}

/** The Figures page when no project is open. */
export function ResearchFiguresNoProject(): React.JSX.Element {
  return (
    <section
      aria-label={translate('research.navigation.figures', 'Figures')}
      className="flex min-h-0 flex-1 flex-col bg-background"
    >
      <ResearchPageHeader title={translate('research.navigation.figures', 'Figures')} />
      <ResearchPageBody>
        <ResearchEmptyState
          icon={Shapes}
          title={translate('research.figures.noProject', 'No project open')}
        >
          {translate('research.figures.noProjectBody', 'Open a project to draw its figures')}
        </ResearchEmptyState>
      </ResearchPageBody>
    </section>
  )
}
