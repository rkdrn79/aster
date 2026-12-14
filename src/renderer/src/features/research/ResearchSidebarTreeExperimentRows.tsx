import { useEffect, useRef, useState } from 'react'
import { Archive, ArchiveRestore, AppWindow, Pencil, Search, Trash2 } from 'lucide-react'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { ResearchPageWindowMenu } from './ResearchPageWindowMenu'
import { ResearchTreeRowMenu } from './ResearchTreeRowMenu'
import { useDeleteResearchExperiment } from './research-experiment-delete'
import {
  findResearchExperimentRecord,
  openResearchExperimentInNewWindow,
  renameResearchExperiment,
  toggleArchiveResearchExperiment
} from './research-experiment-manage'
import {
  canOpenResearchPageWindows,
  openResearchPageInNewWindow,
  researchPageDragProps
} from './research-page-window-open'
import {
  setResearchExperimentQuery,
  setResearchShowArchived
} from './research-sidebar-experiment-filter'
import type { ResearchTreeRow } from './research-sidebar-tree'
import {
  ResearchTreeItemShell,
  ResearchTreeRowContent,
  TreeRowFace,
  researchTreeRowLabel
} from './ResearchSidebarTreeRow'

type ShellHandlers = {
  current: boolean
  tabStop: boolean
  onFocusRow: (id: string) => void
  onActivate: (row: ResearchTreeRow) => void
  onToggle: (row: ResearchTreeRow) => void
}

/** The Experiment's actions, the same in the right-click menu and the "⋯" button. */
function ExperimentMenuItems({
  experiment,
  onRename,
  keepFocus
}: {
  experiment: Extract<ResearchTreeRow, { kind: 'experiment' }>['experiment']
  onRename: () => void
  keepFocus: () => void
}): React.JSX.Element {
  const deleteExperiment = useDeleteResearchExperiment()
  const archived = experiment.archived === true
  return (
    <>
      <DropdownMenuItem
        onSelect={() => {
          keepFocus()
          onRename()
        }}
      >
        <Pencil aria-hidden />
        {translate('research.tree.rename', 'Rename')}
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() =>
          void toggleArchiveResearchExperiment({
            id: experiment.id,
            name: experiment.name,
            archived
          })
        }
      >
        {archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
        {archived
          ? translate('research.tree.unarchive', 'Unarchive')
          : translate('research.tree.archive', 'Archive')}
      </DropdownMenuItem>
      {canOpenResearchPageWindows() ? (
        <DropdownMenuItem onSelect={() => void openResearchExperimentInNewWindow(experiment)}>
          <AppWindow aria-hidden />
          {translate('research.tree.openInWindow', 'Open in new window')}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        variant="destructive"
        onSelect={() => {
          const record = findResearchExperimentRecord(experiment.id)
          if (record) {
            void deleteExperiment(record)
          }
        }}
      >
        <Trash2 aria-hidden />
        {translate('research.tree.delete', 'Delete…')}
      </DropdownMenuItem>
    </>
  )
}

/** The name as a field, in the row: Enter or leaving it saves, Esc cancels. */
function RenameField({
  experimentId,
  name,
  onDone
}: {
  experimentId: string
  name: string
  onDone: (outcome: 'saved' | 'cancelled' | 'left') => void
}): React.JSX.Element {
  const [value, setValue] = useState(name)
  const settled = useRef(false)

  function finish(outcome: 'saved' | 'cancelled' | 'left'): void {
    // Why: Enter and blur both land here; the first one wins.
    if (settled.current) {
      return
    }
    settled.current = true
    if (outcome !== 'cancelled') {
      void renameResearchExperiment(experimentId, value)
    }
    onDone(outcome)
  }
  return (
    <form
      className="px-1"
      onSubmit={(event) => {
        event.preventDefault()
        finish('saved')
      }}
    >
      <Input
        density="compact"
        autoFocus
        value={value}
        maxLength={120}
        aria-label={translate('research.tree.renameField', 'Rename {{name}}', { name })}
        onChange={(event) => setValue(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={() => finish('left')}
        onKeyDown={(event) => {
          // Why: the tree walks rows on arrows; here they move the caret.
          event.stopPropagation()
          if (event.key === 'Escape') {
            event.preventDefault()
            finish('cancelled')
          }
        }}
      />
    </form>
  )
}

/** An Experiment: its dot and number, its chats under it, and its actions on the row. */
export function ExperimentTreeRow({
  row,
  handlers
}: {
  row: Extract<ResearchTreeRow, { kind: 'experiment' }>
  handlers: ShellHandlers
}): React.JSX.Element {
  const { experiment } = row
  const { current, tabStop, onFocusRow, onActivate, onToggle } = handlers
  const [renaming, setRenaming] = useState(false)
  const shellRef = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)
  const manageable = experiment.manageable === true

  useEffect(() => {
    if (!renaming && restoreFocus.current) {
      restoreFocus.current = false
      shellRef.current?.focus({ preventScroll: true })
    }
  }, [renaming])

  const shell = (
    <ResearchTreeItemShell
      ref={shellRef}
      row={row}
      label={researchTreeRowLabel(row, undefined)}
      current={current}
      tabStop={tabStop}
      onFocusRow={onFocusRow}
      onActivate={onActivate}
      className="min-w-0 flex-1"
      aria-keyshortcuts={manageable ? 'F2' : undefined}
      onKeyDown={(event) => {
        if (manageable && event.key === 'F2' && event.target === event.currentTarget) {
          event.preventDefault()
          setRenaming(true)
        }
      }}
    >
      {renaming ? (
        <RenameField
          experimentId={experiment.id}
          name={experiment.name}
          onDone={(outcome) => {
            restoreFocus.current = outcome !== 'left'
            setRenaming(false)
          }}
        />
      ) : (
        <TreeRowFace current={current}>
          <ResearchTreeRowContent row={row} activity={undefined} onToggle={onToggle} />
        </TreeRowFace>
      )}
    </ResearchTreeItemShell>
  )
  if (!manageable) {
    return shell
  }
  return (
    <ResearchTreeRowMenu
      triggerLabel={translate('research.tree.actionsFor', 'Actions for {{name}}', {
        name: experiment.name
      })}
      renderItems={(keepFocus) => (
        <ExperimentMenuItems
          experiment={experiment}
          keepFocus={keepFocus}
          onRename={() => setRenaming(true)}
        />
      )}
    >
      {shell}
    </ResearchTreeRowMenu>
  )
}

/**
 * The Experiments row: it opens the Runs panel; its menu holds "Show archived" once an
 * Experiment is archived, and the project window the row can be dragged to.
 */
export function ExperimentsTreeRow({
  row,
  windowPage,
  handlers,
  label,
  title
}: {
  row: Extract<ResearchTreeRow, { kind: 'experiments' }>
  windowPage: 'research-experiments' | null
  handlers: ShellHandlers
  label: string
  title: string | undefined
}): React.JSX.Element {
  const { current, tabStop, onFocusRow, onActivate, onToggle } = handlers
  const hasArchived = row.archived > 0 || row.showingArchived
  const canWindow = windowPage !== null && canOpenResearchPageWindows()
  const shell = (
    <ResearchTreeItemShell
      row={row}
      label={label}
      title={title}
      current={current}
      tabStop={tabStop}
      onFocusRow={onFocusRow}
      onActivate={onActivate}
      className={hasArchived ? 'min-w-0 flex-1' : undefined}
      {...(windowPage ? researchPageDragProps(windowPage) : {})}
    >
      <TreeRowFace current={current}>
        <ResearchTreeRowContent row={row} activity={undefined} onToggle={onToggle} />
      </TreeRowFace>
    </ResearchTreeItemShell>
  )
  if (hasArchived) {
    return (
      <ResearchTreeRowMenu
        triggerLabel={translate('research.tree.experimentOptions', 'Experiment options')}
        renderItems={() => (
          <>
            <DropdownMenuCheckboxItem
              checked={row.showingArchived}
              onCheckedChange={(checked) => setResearchShowArchived(row.project.key, checked)}
            >
              {translate('research.tree.showArchived', 'Show archived')}
              <span className="ml-auto pl-3 font-mono text-xs text-muted-foreground tabular-nums">
                {row.archived}
              </span>
            </DropdownMenuCheckboxItem>
            {canWindow && windowPage ? (
              <DropdownMenuItem onSelect={() => openResearchPageInNewWindow(windowPage)}>
                <AppWindow aria-hidden />
                {translate('research.tree.openInWindow', 'Open in new window')}
              </DropdownMenuItem>
            ) : null}
          </>
        )}
      >
        {shell}
      </ResearchTreeRowMenu>
    )
  }
  return windowPage ? (
    <ResearchPageWindowMenu page={windowPage}>{shell}</ResearchPageWindowMenu>
  ) : (
    shell
  )
}

/** The search above a long Experiment list; Up and Down leave it, Esc clears it. */
export function ExperimentFilterTreeRow({
  row,
  handlers
}: {
  row: Extract<ResearchTreeRow, { kind: 'experiment-filter' }>
  handlers: Pick<ShellHandlers, 'tabStop' | 'onFocusRow' | 'onActivate'>
}): React.JSX.Element {
  const { tabStop, onFocusRow, onActivate } = handlers
  const label = translate('research.tree.findExperiments', 'Find experiments')
  return (
    <ResearchTreeItemShell
      row={row}
      label={label}
      current={false}
      tabStop={tabStop}
      onFocusRow={onFocusRow}
      onActivate={onActivate}
    >
      <div className="flex h-7 items-center gap-2 px-2">
        <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <Input
          density="compact"
          data-tree-nav=""
          role="searchbox"
          className="min-w-0 flex-1"
          value={row.query}
          placeholder={label}
          aria-label={label}
          maxLength={120}
          onChange={(event) => setResearchExperimentQuery(row.project.key, event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') {
              return
            }
            event.preventDefault()
            event.stopPropagation()
            if (row.query) {
              setResearchExperimentQuery(row.project.key, '')
            } else {
              event.currentTarget.closest<HTMLElement>('[role=treeitem]')?.focus()
            }
          }}
        />
        {row.query ? (
          <span
            aria-label={translate('research.tree.matches', '{{shown}} of {{total}}', {
              shown: row.shown,
              total: row.total
            })}
            className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
          >
            {row.shown}/{row.total}
          </span>
        ) : null}
      </div>
    </ResearchTreeItemShell>
  )
}
