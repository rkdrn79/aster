import { useState } from 'react'
import { NativeChatBackgroundTasksStatus } from './NativeChatBackgroundTasksStatus'
import type { AgentSessionCancelResult } from '../../../../shared/agent-session-wire'
import {
  structuredSessionConfirmedStopsStillListed,
  structuredSessionListedTaskRun,
  type StructuredSessionBackgroundTasksView
} from '../../../../shared/structured-session-background-tasks-view'
import { useStructuredSessionChildRowContext } from './use-structured-session-child-row-context'
import { NativeChatWorkerChips } from './NativeChatWorkerChips'
import type { AgentChildRowContext } from '../../../../shared/agent-child-row-model'
import { buildBackgroundTaskGroupsFromViews } from '../../../../shared/background-task-roster'
import { buildBackgroundTaskGroups } from './background-task-roster'
import type { SubagentTranscriptSource } from './NativeChatWorkerPanels'
import type { WorkerPanelKind } from './native-chat-worker-chips'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import type { StructuredAgentSubagentRoster } from '../../../../shared/structured-agent-session-subagent-roster'

type StoppingBackgroundTasks = {
  sessionId: string
  taskIds: ReadonlySet<string>
  all: boolean
}

/** Each confirmed Stop's task, with the run it was pressed on. */
type ConfirmedStops = { sessionId: string; taskIds: ReadonlyMap<string, string> }

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }
const NO_STOPPING_TASKS: ReadonlySet<string> = new Set()
const NO_CONFIRMED_STOPS: ReadonlyMap<string, string> = new Map()

/** Some listed work is one the strip cannot vouch for, and says so; a chip would count it as live. */
function listsWorkItCannotVouchFor(
  view: StructuredSessionBackgroundTasksView,
  context: AgentChildRowContext | undefined
): boolean {
  const groups = view.children
    ? buildBackgroundTaskGroupsFromViews(view.children, context)
    : buildBackgroundTaskGroups(view.tasks, view.settledTasks)
  return groups.some((group) => group.tasks.some((entry) => entry.state === 'unverifiable'))
}

export function NativeChatStructuredSessionStatus(props: {
  sessionId: string
  /** The session's own status row, whose verdict the strip's children read. */
  paneKey: string
  isVisible: boolean
  backgroundTasks: StructuredSessionBackgroundTasksView
  stopBackgroundTask: (taskId?: string) => Promise<AgentSessionCancelResult | null>
  /** The host that owns the chat, which also holds the research watches that wake it. */
  target?: RuntimeClientTarget
  subagentRoster?: StructuredAgentSubagentRoster
  /** Where an opened subagent's steps are read from. */
  transcript?: SubagentTranscriptSource
  /** Changes when a turn ends, which is when an agent has likely set a watch. */
  refreshKey?: unknown
}): React.JSX.Element {
  const [stopping, setStopping] = useState<StoppingBackgroundTasks | null>(null)
  // Stops the host confirmed, with the run each was pressed on: each row keeps its stopping button
  // until that run leaves the strip.
  const [confirmed, setConfirmed] = useState<ConfirmedStops | null>(null)
  const [expanded, setExpanded] = useState<{ sessionId: string; expanded: boolean } | null>(null)
  const [openChip, setOpenChip] = useState<{
    sessionId: string
    kind: WorkerPanelKind | null
  } | null>(null)
  const activeStopping = stopping?.sessionId === props.sessionId ? stopping : null
  const activeConfirmed = confirmed?.sessionId === props.sessionId ? confirmed.taskIds : null
  const confirmedListed = activeConfirmed
    ? structuredSessionConfirmedStopsStillListed(props.backgroundTasks, activeConfirmed)
    : null
  if (confirmedListed !== activeConfirmed) {
    // A row that left and came back is a task the Stop did not end, so it offers Stop again.
    setConfirmed(
      confirmedListed?.size ? { sessionId: props.sessionId, taskIds: confirmedListed } : null
    )
  }
  const stoppingTaskIds = confirmedListed?.size
    ? new Set([...(activeStopping?.taskIds ?? NO_STOPPING_TASKS), ...confirmedListed.keys()])
    : (activeStopping?.taskIds ?? NO_STOPPING_TASKS)
  const childRowContext = useStructuredSessionChildRowContext(props.paneKey)

  const onStop = (taskId?: string) => {
    const sessionId = props.sessionId
    // A provider may reuse the row's id for the task's next run, which this Stop did not end.
    const run = taskId ? structuredSessionListedTaskRun(props.backgroundTasks, taskId) : null
    setStopping((current) => {
      const taskIds = new Set(
        current?.sessionId === sessionId ? current.taskIds : NO_STOPPING_TASKS
      )
      if (taskId) {
        taskIds.add(taskId)
      }
      return {
        sessionId,
        taskIds,
        all: taskId ? current?.sessionId === sessionId && current.all : true
      }
    })
    void props
      .stopBackgroundTask(taskId)
      .then((result) => {
        if (taskId && run !== null && result?.cancelled) {
          setConfirmed((current) => ({
            sessionId,
            taskIds: new Map([
              ...(current?.sessionId === sessionId ? current.taskIds : NO_CONFIRMED_STOPS),
              [taskId, run]
            ])
          }))
        }
      })
      .finally(() => {
        setStopping((current) => {
          if (current?.sessionId !== sessionId) {
            return current
          }
          const taskIds = new Set(current.taskIds)
          if (taskId) {
            taskIds.delete(taskId)
          }
          const all = taskId ? current.all : false
          return taskIds.size === 0 && !all ? null : { sessionId, taskIds, all }
        })
      })
  }

  return (
    <NativeChatWorkerChips
      sessionId={props.sessionId}
      paneKey={props.paneKey}
      target={props.target ?? LOCAL_TARGET}
      isVisible={props.isVisible}
      refreshKey={props.refreshKey}
      backgroundTasks={props.backgroundTasks}
      subagentRoster={props.subagentRoster}
      transcript={props.transcript}
      supportsTaskStop={props.backgroundTasks.supportsStop}
      stoppingTaskIds={stoppingTaskIds}
      onStop={onStop}
      tasksExpanded={expanded?.sessionId === props.sessionId && expanded.expanded}
      onToggleTasks={() =>
        setExpanded({
          sessionId: props.sessionId,
          expanded: !(expanded?.sessionId === props.sessionId && expanded.expanded)
        })
      }
      // One row: the strip's counts are the chips, so with chips showing it draws only its list.
      // The strip keeps its own header when it says what the chips cannot: a child it cannot vouch
      // for (a chip counts it as working), or the only Stop a host offers (an untargeted one) with
      // no chip to open the list that holds it.
      renderTasks={({ chips, hasTasksChip, listId }) => {
        if (!props.backgroundTasks.show) {
          return null
        }
        const listOnly =
          chips &&
          !listsWorkItCannotVouchFor(props.backgroundTasks, childRowContext) &&
          (hasTasksChip || !props.backgroundTasks.offersStopAll)
        return (
          <NativeChatBackgroundTasksStatus
            isVisible={props.isVisible}
            tasks={props.backgroundTasks.tasks}
            settledTasks={props.backgroundTasks.settledTasks}
            {...(props.backgroundTasks.children
              ? { childViews: props.backgroundTasks.children, childRowContext }
              : {})}
            indicatorActive={props.backgroundTasks.isMonitoring}
            supportsTaskStop={props.backgroundTasks.supportsStop}
            offersStopAll={props.backgroundTasks.offersStopAll}
            incomplete={props.backgroundTasks.incomplete}
            stoppingTaskIds={stoppingTaskIds}
            stoppingAll={activeStopping?.all ?? false}
            // A list with no chip to close it stays shut, however it was left open.
            expanded={
              expanded?.sessionId === props.sessionId &&
              expanded.expanded &&
              (!listOnly || hasTasksChip)
            }
            onExpandedChange={(value) =>
              setExpanded({ sessionId: props.sessionId, expanded: value })
            }
            onStop={onStop}
            listOnly={listOnly}
            listId={listId}
          />
        )
      }}
      openKind={openChip?.sessionId === props.sessionId ? openChip.kind : null}
      onOpenKindChange={(kind) => setOpenChip({ sessionId: props.sessionId, kind })}
    />
  )
}
