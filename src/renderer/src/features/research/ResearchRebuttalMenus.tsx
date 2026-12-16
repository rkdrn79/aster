// Menus the Rebuttal page shares: one list of actions rendered as a ⋯ menu and as a right-click
// menu (so both always offer the same things), and the "take every reply out" items.
import { Fragment, type MouseEvent, type ReactElement } from 'react'
import { Copy, Download, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import {
  copyAllReplies,
  copyReviewerReply,
  saveAllReplies
} from './research-rebuttal-export-actions'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import { copyTextWithToast } from './research-save-to-computer'

export type RebuttalMenuEntry = {
  id: string
  label: string
  icon: LucideIcon
  onSelect: () => void
  disabled?: boolean
  /** A divider above this entry. */
  separated?: boolean
}

/** Copy a reviewer's whole reply, or their review as written: on the reviewer's page and rail. */
export function reviewerCopyEntries(
  snapshot: RebuttalSnapshot,
  reviewerId: string,
  drafted: number
): RebuttalMenuEntry[] {
  const reviewText = snapshot.reviews[reviewerId] ?? ''
  return [
    {
      id: 'copy-reply',
      label: translate('research.rebuttal.reviewer.copyReply', 'Copy reply to {{id}}', {
        id: reviewerId
      }),
      icon: Copy,
      disabled: drafted === 0,
      onSelect: () => copyReviewerReply(snapshot, reviewerId)
    },
    {
      id: 'copy-review',
      label: translate('research.rebuttal.reviewer.copyReview', 'Copy the review text'),
      icon: Copy,
      disabled: !reviewText.trim(),
      onSelect: () =>
        void copyTextWithToast(
          reviewText,
          translate('research.rebuttal.reviewer.reviewWhat', 'review')
        )
    }
  ]
}

/** The entries of a ⋯ menu. */
export function RebuttalDropdownEntries({
  entries
}: {
  entries: readonly RebuttalMenuEntry[]
}): React.JSX.Element {
  return (
    <>
      {entries.map((entry, index) => (
        <Fragment key={entry.id}>
          {entry.separated && index > 0 ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem disabled={entry.disabled} onSelect={entry.onSelect}>
            <entry.icon aria-hidden /> {entry.label}
          </DropdownMenuItem>
        </Fragment>
      ))}
    </>
  )
}

// Why this guard: over text being typed or selected, right-click keeps its own menu (cut, copy,
// paste, spelling), so the row's menu only opens on the row itself.
function keepNativeMenu(event: MouseEvent<HTMLElement>): void {
  const target = event.target
  if (
    target instanceof HTMLElement &&
    target.closest('textarea, input, [contenteditable="true"]')
  ) {
    event.stopPropagation()
    return
  }
  const selection = window.getSelection()
  if (
    selection &&
    !selection.isCollapsed &&
    selection.toString().trim() &&
    event.currentTarget.contains(selection.anchorNode)
  ) {
    event.stopPropagation()
  }
}

/** The same entries as a right-click menu on `children` (one element that takes a ref). */
export function RebuttalContextMenu({
  entries,
  children
}: {
  entries: readonly RebuttalMenuEntry[]
  children: ReactElement
}): React.JSX.Element {
  if (!entries.length) {
    return children
  }
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild onContextMenuCapture={keepNativeMenu}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent>
        {entries.map((entry, index) => (
          <Fragment key={entry.id}>
            {entry.separated && index > 0 ? <ContextMenuSeparator /> : null}
            <ContextMenuItem disabled={entry.disabled} onSelect={entry.onSelect}>
              <entry.icon aria-hidden /> {entry.label}
            </ContextMenuItem>
          </Fragment>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** Copy every reply, or save them as one Markdown or text file on this computer. */
export function RebuttalExportItems({
  snapshot
}: {
  snapshot: RebuttalSnapshot
}): React.JSX.Element {
  return (
    <>
      <DropdownMenuItem onSelect={() => void copyAllReplies(snapshot)}>
        <Copy aria-hidden /> {translate('research.rebuttal.menu.copyAll', 'Copy all replies')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void saveAllReplies(snapshot, 'markdown')}>
        <Download aria-hidden />{' '}
        {translate('research.rebuttal.menu.saveMarkdown', 'Save as one Markdown file…')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void saveAllReplies(snapshot, 'text')}>
        <Download aria-hidden />{' '}
        {translate('research.rebuttal.menu.saveText', 'Save as one text file…')}
      </DropdownMenuItem>
    </>
  )
}

/** The Finish and General views' export button. */
export function RebuttalExportButton({
  snapshot
}: {
  snapshot: RebuttalSnapshot
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="xs" variant="ghost">
          <Download aria-hidden /> {translate('research.rebuttal.menu.export', 'Export all')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <RebuttalExportItems snapshot={snapshot} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
