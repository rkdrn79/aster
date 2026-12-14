import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { ResearchAgentPickerMenuItems } from './ResearchAgentPicker'
import { ConversationTreeRow } from './ResearchSidebarTreeConversationRow'
import {
  ExperimentFilterTreeRow,
  ExperimentTreeRow,
  ExperimentsTreeRow
} from './ResearchSidebarTreeExperimentRows'
import { CloseColumnButton, ResearchColumnFocusMark } from './ResearchNavigationProjectRow'
import { ResearchOptionsMenu } from './ResearchOptionsMenu'
import { ResearchPageWindowMenu } from './ResearchPageWindowMenu'
import { ResearchProjectRowMenu } from './ResearchProjectRowMenu'
import { ResearchProjectSwitcher } from './ResearchProjectSwitcher'
import {
  ResearchTreeItemShell,
  ResearchTreeRowContent,
  TreeRowFace,
  researchTreeRowLabel
} from './ResearchSidebarTreeRow'
import { researchErrorText } from './research-error-text'
import { createResearchExperiment } from './research-experiment-create'
import type { ResearchHomeActivity } from './research-home-activity'
import type { ResearchHomeProject } from './research-home-projects'
import { researchPageDragProps, researchProjectDragProps } from './research-page-window-open'
import {
  researchProjectWorkspace,
  researchSpaceWindowPage,
  startResearchHubChat
} from './research-sidebar-open'
import { researchPageShortcutKeys } from './research-page-shortcut-order'
import type { ResearchTreeRow } from './research-sidebar-tree'
import { focusTreeRow } from './research-sidebar-tree-focus'
import type { ResearchTreeRowPlace } from './research-sidebar-tree-current'
import { TreeAddButton } from './ResearchSidebarTreeParts'
import { isContextMenuKey } from './ResearchTreeRowMenu'
import { MAIN_COLUMN } from './research-split-layout'
import { closeResearchSplitMainColumn } from './research-split-open'
import { useResearchSplit } from './research-split-store'
import { selectResearchWorkspaceContext } from './research-workspace-context'

/** The chord that opens this row, for the open project's Chat, Experiments and spaces. */
function shortcutOf(
  row: ResearchTreeRow,
  activeProjectKey: string | null,
  keybindings: Parameters<typeof researchPageShortcutKeys>[1]
): string | null {
  if (!('project' in row) || row.project.key !== activeProjectKey) {
    return null
  }
  if (row.kind === 'chats') {
    return researchPageShortcutKeys('chat', keybindings)
  }
  if (row.kind === 'experiments') {
    return researchPageShortcutKeys('experiments', keybindings)
  }
  return row.kind === 'space' ? researchPageShortcutKeys(row.space, keybindings) : null
}

export type RowHandlers = {
  tabStopId: string | null
  onFocusRow: (id: string) => void
  onActivate: (row: ResearchTreeRow) => void
  onToggle: (row: ResearchTreeRow) => void
}

/**
 * The Chats row: unfolds its chats, and its "+" (or the row's menu key, or a right-click) opens
 * the agent list; the pick starts the chat in that project's hub.
 */
function ChatsTreeRow({
  row,
  label,
  title,
  place,
  tabStop,
  open,
  onOpenChange,
  onFocusRow,
  onActivate,
  onToggle
}: {
  row: Extract<ResearchTreeRow, { kind: 'chats' }>
  label: string
  title: string | undefined
  place: ResearchTreeRowPlace
  tabStop: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onFocusRow: (id: string) => void
  onActivate: (row: ResearchTreeRow) => void
  onToggle: (row: ResearchTreeRow) => void
}): React.JSX.Element {
  const activeWorkspaceId = useAppStore((state) => state.activeWorktreeId)
  const workspaceId = researchProjectWorkspace(row.project, activeWorkspaceId).id
  const addLabel = translate('research.tree.newChatIn', 'New chat in {{name}}', {
    name: row.project.name
  })
  return (
    <ResearchTreeItemShell
      row={row}
      label={label}
      title={title}
      place={place}
      tabStop={tabStop}
      onFocusRow={onFocusRow}
      onActivate={onActivate}
      aria-haspopup="menu"
      aria-keyshortcuts="Shift+F10"
      onKeyDown={(event) => {
        if (isContextMenuKey(event) && event.target === event.currentTarget) {
          event.preventDefault()
          onOpenChange(true)
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        onOpenChange(true)
      }}
    >
      <TreeRowFace place={place}>
        <ResearchTreeRowContent row={row} activity={undefined} onToggle={onToggle} />
        <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
          <DropdownMenuTrigger asChild>
            <TreeAddButton label={addLabel} shown={row.count === 0} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="min-w-56"
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              focusTreeRow(document.body, row.id)
            }}
          >
            <DropdownMenuLabel>
              {translate('research.hub.startWith', 'Start a chat with')}
            </DropdownMenuLabel>
            <ResearchAgentPickerMenuItems
              workspaceId={workspaceId}
              onPick={(agent) => void startResearchHubChat(row.project, agent)}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </TreeRowFace>
    </ResearchTreeItemShell>
  )
}

/** "New experiment": a small form beside the Experiments row, which starts one in the open workspace. */
function NewExperimentPopover({
  rowId,
  open,
  onOpenChange,
  children
}: {
  rowId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
}): React.JSX.Element {
  const context = useAppStore(useShallow(selectResearchWorkspaceContext))
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function create(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (!name.trim() || creating) {
      return
    }
    setCreating(true)
    setError(null)
    try {
      if (await createResearchExperiment(context, name)) {
        setName('')
        onOpenChange(false)
      }
    } catch (cause) {
      setError(
        translate('research.tree.createFailed', 'Could not create the experiment. {{reason}}', {
          reason: researchErrorText(cause)
        })
      )
    } finally {
      setCreating(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>
        <div>{children}</div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-64"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          focusTreeRow(document.body, rowId)
        }}
      >
        <form className="space-y-2 p-3" onSubmit={(event) => void create(event)}>
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={translate('research.tree.experimentName', 'Experiment name')}
            aria-label={translate('research.tree.experimentName', 'Experiment name')}
            maxLength={120}
          />
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <Button size="xs" type="submit" disabled={creating || !name.trim()}>
            {translate('research.tree.createExperiment', 'Create')}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}

/** The open project in the main column, when projects sit side by side: its column mark and close. */
function MainColumnMarks({ project }: { project: ResearchHomeProject }): React.JSX.Element | null {
  const split = useResearchSplit((state) => state.sides.length > 0)
  const focused = useResearchSplit((state) => state.focused === MAIN_COLUMN)
  if (!split) {
    return null
  }
  return (
    <>
      <ResearchColumnFocusMark shown={focused} />
      <CloseColumnButton
        label={translate('research.tree.closeColumn', 'Close {{name}}', { name: project.name })}
        onClose={closeResearchSplitMainColumn}
      />
    </>
  )
}

export function TreeRowView({
  row,
  place,
  activity,
  activeProjectKey,
  pickerOpen,
  onPickerOpenChange,
  handlers
}: {
  row: ResearchTreeRow
  place: ResearchTreeRowPlace
  activity: ResearchHomeActivity | undefined
  activeProjectKey: string | null
  pickerOpen: boolean
  onPickerOpenChange: (id: string, open: boolean) => void
  handlers: RowHandlers
}): React.JSX.Element {
  const { tabStopId, onFocusRow, onActivate, onToggle } = handlers
  const tabStop = tabStopId === row.id
  const current = place === 'current'
  const shell = { row, place, tabStop, onFocusRow, onActivate }
  const label = researchTreeRowLabel(row, activity)
  const keybindings = useAppStore((state) => state.keybindings)
  const shortcutKeys = shortcutOf(row, activeProjectKey, keybindings)
  // Why a tooltip: ⌘1 to ⌘7 open the open project's rows in order, and the row says its own.
  const hint = shortcutKeys
    ? translate('research.tree.shortcutHint', '{{name}} ({{keys}})', {
        name: label,
        keys: shortcutKeys
      })
    : undefined

  switch (row.kind) {
    case 'conversation':
    case 'experiment-chat':
      return (
        <ConversationTreeRow
          row={row}
          current={current}
          tabStop={tabStop}
          onFocusRow={onFocusRow}
          onActivate={onActivate}
        />
      )
    case 'home':
      return (
        <ResearchProjectSwitcher anchorOnly>
          <ResearchTreeItemShell {...shell} label={label} className="flex items-center gap-1">
            <TreeRowFace place={place} className="flex-1">
              <ResearchTreeRowContent row={row} activity={activity} onToggle={onToggle} />
            </TreeRowFace>
            <ResearchOptionsMenu />
          </ResearchTreeItemShell>
        </ResearchProjectSwitcher>
      )
    case 'project': {
      const primary = row.project.workspaces[0]
      return (
        <ResearchProjectRowMenu project={row.project} showTrigger className="gap-1">
          <ResearchTreeItemShell
            {...shell}
            label={label}
            className="flex min-w-0 flex-1 items-center gap-1"
            {...researchProjectDragProps(primary)}
          >
            <TreeRowFace place={place} header className="flex-1">
              <ResearchTreeRowContent row={row} activity={activity} onToggle={onToggle} />
            </TreeRowFace>
            {row.project.key === activeProjectKey ? (
              <MainColumnMarks project={row.project} />
            ) : null}
          </ResearchTreeItemShell>
        </ResearchProjectRowMenu>
      )
    }
    case 'experiments': {
      const item = (
        <ExperimentsTreeRow
          row={row}
          label={label}
          title={hint}
          windowPage={row.project.key === activeProjectKey ? 'research-experiments' : null}
          handlers={{ place, tabStop, onFocusRow, onActivate, onToggle }}
          onCreate={() => onPickerOpenChange(row.id, true)}
          creating={pickerOpen}
        />
      )
      return row.canCreate ? (
        <NewExperimentPopover
          rowId={row.id}
          open={pickerOpen}
          onOpenChange={(open) => onPickerOpenChange(row.id, open)}
        >
          {item}
        </NewExperimentPopover>
      ) : (
        item
      )
    }
    case 'experiment':
      return (
        <ExperimentTreeRow
          row={row}
          handlers={{ place, tabStop, onFocusRow, onActivate, onToggle }}
        />
      )
    case 'experiment-filter':
      return <ExperimentFilterTreeRow row={row} handlers={{ tabStop, onFocusRow, onActivate }} />
    case 'space': {
      // Why only the open project: a window or drag opens the page of the workspace on screen.
      const windowPage =
        row.project.key === activeProjectKey ? researchSpaceWindowPage(row.space) : null
      const item = (
        <ResearchTreeItemShell
          {...shell}
          label={label}
          title={hint}
          {...(windowPage ? researchPageDragProps(windowPage) : {})}
        >
          <TreeRowFace place={place}>
            <ResearchTreeRowContent row={row} activity={activity} onToggle={onToggle} />
          </TreeRowFace>
        </ResearchTreeItemShell>
      )
      return windowPage ? (
        <ResearchPageWindowMenu page={windowPage}>{item}</ResearchPageWindowMenu>
      ) : (
        item
      )
    }
    case 'chats':
      return (
        <ChatsTreeRow
          row={row}
          label={label}
          title={hint}
          place={place}
          tabStop={tabStop}
          open={pickerOpen}
          onOpenChange={(open) => onPickerOpenChange(row.id, open)}
          onFocusRow={onFocusRow}
          onActivate={onActivate}
          onToggle={onToggle}
        />
      )
    case 'planning':
    case 'compute':
    case 'terminal-worktree':
    case 'terminal-agent':
    case 'terminal-task':
    case 'terminal-empty':
    case 'more':
      return (
        <ResearchTreeItemShell {...shell} label={label}>
          <TreeRowFace place={place}>
            <ResearchTreeRowContent row={row} activity={activity} onToggle={onToggle} />
          </TreeRowFace>
        </ResearchTreeItemShell>
      )
  }
}
