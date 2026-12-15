import { ChevronDown, CloudDownload, FileText, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
  const label = `${meta.reviewers.length} ${meta.reviewers.length === 1 ? 'review' : 'reviews'}${fromOpenReview ? ' · OpenReview' : ''}`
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
        <DropdownMenuLabel>{meta.forum ? `From ${meta.forum}` : 'Added by hand'}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onImportAgain}>
          <CloudDownload aria-hidden /> Import again from OpenReview…
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onAddReviewer}>
          <Plus aria-hidden /> Add a reviewer…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
