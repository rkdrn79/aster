import { useId, useMemo, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ChevronDown } from 'lucide-react'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import type { StructuredAgentSubagentRoster } from '../../../../shared/structured-agent-session-subagent-roster'
import type { StructuredSessionBackgroundTasksView } from '../../../../shared/structured-session-background-tasks-view'
import { useAppStore } from '@/store'
import { cn } from '@/lib/utils'
import { NATIVE_CHAT_OUTLINE_AXIS_INSET_CLASS } from './native-chat-appearance-style'
import {
  panelSubagents,
  subagentWorkers,
  taskSummary,
  workerChips,
  type WorkerChip,
  type WorkerPanelKind
} from './native-chat-worker-chips'
import { workerChipLabel, workerChipsSummary } from './native-chat-worker-chip-words'
import { nativeChatOrchestrationWorkers } from './native-chat-orchestration-workers'
import { nativeChatHostWorkers } from './native-chat-host-workers'
import { useResearchHostWorkersFor } from '@/features/research/research-host-workers'
import { NativeChatWorkerDot } from './NativeChatWorkerDot'
import { useChatResearchWatches } from './use-chat-research-watches'
import {
  NativeChatWatchesPanel,
  NativeChatSubagentsPanel,
  type SubagentTranscriptSource
} from './NativeChatWorkerPanels'

/**
 * Chips above the composer for the chat's live subagents, background tasks and watches, such as
 * "2 subagents · 1 background task · 1 watch". A chip opens a panel with that work's live steps and
 * its answer. With nothing live there is no row.
 */
export function NativeChatWorkerChips(props: {
  sessionId: string
  paneKey: string
  target: RuntimeClientTarget
  isVisible: boolean
  /** Changes when a turn ends, which is when an agent has likely set a new watch. */
  refreshKey?: unknown
  backgroundTasks: StructuredSessionBackgroundTasksView
  subagentRoster?: StructuredAgentSubagentRoster
  transcript?: SubagentTranscriptSource
  supportsTaskStop: boolean
  stoppingTaskIds: ReadonlySet<string>
  onStop: (taskId?: string) => void
  /** The tasks chip opens the background tasks' list, with its Stop buttons, which the chat draws
   *  through `renderTasks` rather than this row drawing a second one. */
  tasksExpanded: boolean
  onToggleTasks: () => void
  /**
   * The background-tasks strip, handed what it needs to decide how to draw: `chips` is whether this
   * row is showing at all, `hasTasksChip` whether it has the chip that opens the strip's list, and
   * `listId` is the id that chip controls. The strip folds into the row only when the row can open
   * it; with no chip to speak for it the strip stands alone, counts and all.
   */
  renderTasks?: (strip: { chips: boolean; hasTasksChip: boolean; listId: string }) => ReactNode
  /** Owned by the parent: the row unmounts between two pieces of a fan-out, and a panel the reader
   *  opened should still be open when it returns. */
  openKind: WorkerPanelKind | null
  onOpenKindChange: (kind: WorkerPanelKind | null) => void
}): React.JSX.Element | null {
  const panelId = useId()
  const tasksListId = `${panelId}-tasks`
  const sources = useAppStore(
    useShallow((state) => ({
      runtimeAgentOrchestrationByPaneKey: state.runtimeAgentOrchestrationByPaneKey,
      agentStatusByPaneKey: state.agentStatusByPaneKey,
      retainedAgentsByPaneKey: state.retainedAgentsByPaneKey,
      unifiedTabsByWorktree: state.unifiedTabsByWorktree
    }))
  )
  // Workers its host started for this chat (an art director it asked for) count as its subagents.
  const hostWorkers = useResearchHostWorkersFor(props.sessionId)
  const orchestrationWorkers = useMemo(
    () => [
      ...nativeChatOrchestrationWorkers(sources, props.paneKey),
      ...nativeChatHostWorkers(hostWorkers, props.paneKey, sources.unifiedTabsByWorktree)
    ],
    [sources, props.paneKey, hostWorkers]
  )
  const watches = useChatResearchWatches({
    target: props.target,
    sessionId: props.sessionId,
    isVisible: props.isVisible,
    refreshKey: props.refreshKey
  })
  const subagents = useMemo(
    () =>
      subagentWorkers({
        roster: props.subagentRoster,
        backgroundTasks: props.backgroundTasks,
        workers: orchestrationWorkers,
        supportsTaskStop: props.supportsTaskStop
      }),
    [props.subagentRoster, props.backgroundTasks, orchestrationWorkers, props.supportsTaskStop]
  )
  const tasks = useMemo(() => taskSummary(props.backgroundTasks), [props.backgroundTasks])
  const chips = useMemo(
    () => workerChips({ subagents, tasks, watches }),
    [subagents, tasks, watches]
  )
  if (chips.length === 0) {
    // Nothing for a chip to count, so the strip, if it has anything to say, says it alone.
    return props.renderTasks ? (
      <>{props.renderTasks({ chips: false, hasTasksChip: false, listId: tasksListId })}</>
    ) : null
  }
  const open = chips.some((chip) => chip.kind === props.openKind) ? props.openKind : null

  return (
    <>
      <section
        aria-label={workerChipsSummary(chips)}
        data-native-chat-worker-chips="true"
        className={cn(
          'shrink-0 bg-chat-canvas px-3 pt-2 sm:px-4',
          NATIVE_CHAT_OUTLINE_AXIS_INSET_CLASS
        )}
      >
        <div className="mx-auto w-full max-w-(--chat-content-max-width)">
          <ul role="list" className="flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <li key={chip.kind}>
                <WorkerChipButton
                  chip={chip}
                  expanded={chip.kind === 'tasks' ? props.tasksExpanded : open === chip.kind}
                  controls={chip.kind === 'tasks' ? tasksListId : panelId}
                  onToggle={() =>
                    chip.kind === 'tasks'
                      ? props.onToggleTasks()
                      : props.onOpenKindChange(open === chip.kind ? null : chip.kind)
                  }
                />
              </li>
            ))}
          </ul>
          {open ? (
            <div
              id={panelId}
              className="scrollbar-sleek mt-2 max-h-72 overflow-y-auto rounded-lg border border-border bg-muted/50 p-2 text-xs text-muted-foreground"
            >
              {open === 'subagents' ? (
                <NativeChatSubagentsPanel
                  workers={panelSubagents(subagents)}
                  transcript={props.transcript}
                  stoppingTaskIds={props.stoppingTaskIds}
                  onStop={props.onStop}
                />
              ) : (
                <NativeChatWatchesPanel watches={watches} />
              )}
            </div>
          ) : null}
        </div>
      </section>
      {props.renderTasks?.({
        chips: true,
        hasTasksChip: chips.some((chip) => chip.kind === 'tasks'),
        listId: tasksListId
      })}
    </>
  )
}

function WorkerChipButton(props: {
  chip: WorkerChip
  expanded: boolean
  controls: string | undefined
  onToggle: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-expanded={props.expanded}
      aria-controls={props.expanded ? props.controls : undefined}
      onClick={props.onToggle}
      className={cn(
        'flex h-8 items-center gap-2 rounded-lg border border-border px-3 text-xs outline-none',
        'transition-colors duration-(--duration-fast) ease-out-quint motion-reduce:transition-none',
        'hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring',
        props.expanded ? 'bg-accent text-accent-foreground' : 'bg-muted/50 text-muted-foreground'
      )}
    >
      <NativeChatWorkerDot dot={props.chip.dot} />
      <span className="font-medium tabular-nums text-foreground">
        {workerChipLabel(props.chip)}
      </span>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          'size-4 transition-transform duration-(--duration-fast) ease-out-quint motion-reduce:transition-none',
          props.expanded && 'rotate-180'
        )}
      />
    </button>
  )
}
