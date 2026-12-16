import { CloudOff, MessageSquareReply, Plus, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { ResearchEmptyState } from './ResearchPageLayout'

/**
 * What the Rebuttal page shows before a rebuttal is open: loading, a server that is not
 * connected (said quietly, with a retry, never as "No rebuttal yet"), a read that failed, or
 * the first-time start.
 */
export function ResearchRebuttalPageState({
  loading,
  offline,
  error,
  onRetry,
  onNew
}: {
  loading: boolean
  offline: boolean
  error: string | null
  onRetry: () => void
  onNew: () => void
}): React.JSX.Element {
  if (loading) {
    return (
      <div role="status" className="space-y-3" aria-live="polite">
        <span className="sr-only">
          {translate('research.rebuttal.page.loading', 'Loading rebuttals…')}
        </span>
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            aria-hidden
            className="h-20 animate-pulse rounded-xl bg-muted/60 motion-reduce:animate-none"
          />
        ))}
      </div>
    )
  }
  const retry = (
    <Button size="sm" variant="outline" onClick={onRetry}>
      <RotateCw aria-hidden /> {translate('research.rebuttal.page.retry', 'Try again')}
    </Button>
  )
  if (offline) {
    return (
      <ResearchEmptyState
        icon={CloudOff}
        title={translate('research.hostRecords.offline', 'Server not connected')}
        action={retry}
      >
        {translate(
          'research.rebuttal.page.offlineBody',
          'This project lives on a server that is not connected right now. Your rebuttal is safe there; it shows up here once the server is back.'
        )}
      </ResearchEmptyState>
    )
  }
  if (error) {
    return (
      <ResearchEmptyState
        icon={MessageSquareReply}
        title={translate('research.rebuttal.page.errorTitle', "Couldn't read the rebuttals")}
        action={retry}
      >
        {error}
      </ResearchEmptyState>
    )
  }
  return (
    <ResearchEmptyState
      icon={MessageSquareReply}
      title={translate('research.rebuttal.page.emptyTitle', 'No rebuttal yet')}
      action={
        <Button size="sm" onClick={onNew}>
          <Plus aria-hidden /> {translate('research.rebuttal.new.title', 'New rebuttal')}
        </Button>
      }
    >
      {translate(
        'research.rebuttal.page.emptyBody',
        'Start one for this venue round, then bring in the reviews from OpenReview or by paste. Each reviewer gets a page with their concerns next to your replies.'
      )}
    </ResearchEmptyState>
  )
}
