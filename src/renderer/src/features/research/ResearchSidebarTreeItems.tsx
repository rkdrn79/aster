import { useState } from 'react'
import { AppWindow } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { ChatsTreeRow } from './ResearchSidebarTreeChatsRow'
import { ConversationTreeRow } from './ResearchSidebarTreeConversationRow'
import { ClosedChatTreeRow, ClosedChatsTreeRow } from './ResearchSidebarTreeClosedRows'
import {
  ExperimentFilterTreeRow,
  ExperimentTreeRow,
  ExperimentsTreeRow
} from './ResearchSidebarTreeExperimentRows'
import { CloseColumnButton, ResearchColumnFocusMark } from './ResearchNavigationProjectRow'
import { ResearchOptionsMenu } from './ResearchOptionsMenu'
import { ResearchProjectRowMenu } from './ResearchProjectRowMenu'
import { ResearchOrderMenuItems } from './ResearchSidebarTreeOrder'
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
import {
  canOpenResearchPageWindows,
  openResearchPageInNewWindow,
  researchPageDragProps,
  researchProjectDragProps
} from './research-page-window-open'
import { researchSpaceWindowPage } from './research-sidebar-open'
import { researchPageShortcutKeys } from './research-page-shortcut-order'
import type { ResearchSidebarOrder } from './research-sidebar-order'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'
import type { ResearchTreeRow } from './research-sidebar-tree'
import { focusTreeRow } from './research-sidebar-tree-focus'
import type { ResearchTreeRowPlace } from './research-sidebar-tree-current'
import { ResearchTreeRowMenu } from './ResearchTreeRowMenu'
import { MAIN_COLUMN } from './research-split-layout'
import { closeResearchSplitMainColumn } from './research-split-open'
import { useResearchSplit } from './research-split-store'
import { selectResearchWorkspaceContext } from './research-workspace-context'

/** The chord that opens this row, for the open project's Chat, Experiments and spaces. */
function shortcutOf(
  row: ResearchTreeRow,
  activeProjectKey: string | null,
  keybindings: Parameters<typeof researchPageShortcutKeys>[1],
  order: ResearchSidebarOrder
): string | null {
  if (!('project' in row) || row.project.key !== activeProjectKey) {
    return null
  }
  if (row.kind === 'chats') {
    return researchPageShortcutKeys('chat', keybindings, order)
  }
  if (row.kind === 'experiments') {
    return researchPageShortcutKeys('experiments', keybindings, order)
  }
  return row.kind === 'space' ? researchPageShortcutKeys(row.space, keybindings, order) : null
}

export type RowHandlers = {
  tabStopId: string | null
  onFocusRow: (id: string) => void
  onActivate: (row: ResearchTreeRow) => void
  onToggle: (row: ResearchTreeRow) => void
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
  const [optionsRequest, setOptionsRequest] = useState(0)
  const label = researchTreeRowLabel(row, activity)
  const keybindings = useAppStore((state) => state.keybindings)
  const order = useResearchSidebarTreeState((state) => state.order)
  const shortcutKeys = shortcutOf(row, activeProjectKey, keybindings, order)
  // Why a tooltip: ⌘1 to ⌘7 open the open project's rows in the order shown, and the row says its own.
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
          <ResearchTreeItemShell
            {...shell}
            label={label}
            className="flex items-center gap-1"
            onContextMenu={(event) => {
              // Why: right-click on Home offers its ⋯ menu, as every other tree row does.
              if (event.target instanceof Node && event.currentTarget.contains(event.target)) {
                event.preventDefault()
                setOptionsRequest((count) => count + 1)
              }
            }}
          >
            <TreeRowFace place={place} className="flex-1">
              <ResearchTreeRowContent row={row} activity={activity} onToggle={onToggle} />
            </TreeRowFace>
            <ResearchOptionsMenu openRequest={optionsRequest} />
          </ResearchTreeItemShell>
        </ResearchProjectSwitcher>
      )
    case 'project': {
      const primary = row.project.workspaces[0]
      return (
        <ResearchProjectRowMenu project={row.project} showTrigger className="gap-1" orderRow={row}>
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
      const canWindow = windowPage !== null && canOpenResearchPageWindows()
      return (
        <ResearchTreeRowMenu
          triggerLabel={translate('research.tree.actionsFor', 'Actions for {{name}}', {
            name: label
          })}
          renderItems={() => (
            <>
              {canWindow && windowPage ? (
                <DropdownMenuItem onSelect={() => openResearchPageInNewWindow(windowPage)}>
                  <AppWindow aria-hidden />
                  {translate('research.tree.openInWindow', 'Open in new window')}
                </DropdownMenuItem>
              ) : null}
              <ResearchOrderMenuItems row={row} separator={canWindow ? 'before' : null} />
            </>
          )}
        >
          <ResearchTreeItemShell
            {...shell}
            label={label}
            title={hint}
            className="min-w-0 flex-1"
            aria-haspopup="menu"
            aria-keyshortcuts="Shift+F10"
            {...(windowPage ? researchPageDragProps(windowPage) : {})}
          >
            <TreeRowFace place={place}>
              <ResearchTreeRowContent row={row} activity={activity} onToggle={onToggle} />
            </TreeRowFace>
          </ResearchTreeItemShell>
        </ResearchTreeRowMenu>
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
    case 'chats-closed':
      return <ClosedChatsTreeRow row={row} label={label} handlers={{ ...shell, onToggle }} />
    case 'closed-chat':
      return <ClosedChatTreeRow row={row} label={label} handlers={{ ...shell, onToggle }} />
    case 'planning':
    case 'compute':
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
