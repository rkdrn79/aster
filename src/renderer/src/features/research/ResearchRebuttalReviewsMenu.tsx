import { ChevronDown, CloudDownload, FileText, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'

/** Where the reviews came from, and importing again: once reviews are in, this is all that remains. */
export function ResearchRebuttalReviewsMenu({
  snapshot,
  onImportAgain,
  onAddReviewer,
  compact = false
}: {
  snapshot: RebuttalSnapshot
  onImportAgain: () => void
  onAddReviewer: () => void
  /** The icon and the count only (in a hub panel's tab bar). */
  compact?: boolean
}): React.JSX.Element {
  const { meta } = snapshot.bundle
  const fromOpenReview = meta.reviewers.some((reviewer) => reviewer.source === 'openreview')
  const label = `${translate('research.rebuttal.reviewsMenu.count', '{{count}} reviews', {
    count: meta.reviewers.length,
    defaultValue_one: '{{count}} review'
  })}${fromOpenReview ? ' · OpenReview' : ''}`
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {compact ? (
          <Button size="bar" variant="quiet" aria-label={label} title={label}>
            <FileText aria-hidden />
            <span className="tabular-nums">{meta.reviewers.length}</span>
          </Button>
        ) : (
          <Button size="xs" variant="ghost">
            <FileText aria-hidden />
            {label}
            <ChevronDown aria-hidden />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuLabel>
          {meta.forum
            ? translate('research.rebuttal.reviewsMenu.from', 'From {{forum}}', {
                forum: meta.forum
              })
            : translate('research.rebuttal.reviewsMenu.byHand', 'Added by hand')}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onImportAgain}>
          <CloudDownload aria-hidden />{' '}
          {translate('research.rebuttal.reviewsMenu.importAgain', 'Import again from OpenReview…')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onAddReviewer}>
          <Plus aria-hidden />{' '}
          {translate('research.rebuttal.reviewsMenu.addReviewer', 'Add a reviewer…')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
