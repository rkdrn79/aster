import { useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../../shared/agent-session-journal-types'
import type { AgentSessionLatestTurn } from '../../../../shared/agent-session-wire'
import { Button } from '@/components/ui/button'
import { formatUiRelativeTimeFromDate } from '@/i18n/relative-time-format'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { researchWatchConditionText } from '@/features/research/research-watch-condition-text'
import { openSubagentTab } from '../tab-bar/subagent-tab-open'
import { NativeChatMarkdown } from './NativeChatMarkdown'
import { NativeChatWorkerDot } from './NativeChatWorkerDot'
import { sayBackgroundTaskTranslated as sayTask } from './background-task-words-text'
import { nativeChatToolLineLabel } from './native-chat-tool-line-label'
import { workerStateWord } from './native-chat-worker-chip-words'
import type { ChatWatch, SubagentWorker, WorkerDot, WorkerState } from './native-chat-worker-chips'
import {
  subagentRunDetail,
  type WorkerRunDetail,
  type WorkerStep
} from './native-chat-worker-run-detail'
import type { NativeChatLiveSession } from './use-native-chat-live-session'
import { useNativeChatTranscriptProjection } from './use-native-chat-transcript-projection'

const STATE_DOT: Record<WorkerState, WorkerDot> = {
  working: 'working',
  waiting: 'waiting',
  failed: 'failed',
  done: 'watching'
}
const STEP_DOT: Record<WorkerStep['state'], WorkerDot> = {
  running: 'working',
  done: 'watching',
  failed: 'failed'
}

/** What a roster subagent's steps are read from: the same transcript the message list draws. */
export type SubagentTranscriptSource = {
  session: NativeChatLiveSession
  journalItems?: readonly AgentJournalRenderItem[]
  journalSubmissions?: readonly AgentJournalSubmission[]
  journalLatestTurn?: AgentSessionLatestTurn | null
}

function describeToolCall(
  call: Parameters<typeof nativeChatToolLineLabel>[0],
  result: Parameters<typeof nativeChatToolLineLabel>[1]
): string {
  const label = nativeChatToolLineLabel(call, result)
  return [label.verb, label.target].filter(Boolean).join(' ')
}

function SectionLabel({ children }: { children: string }): React.JSX.Element {
  return <p className="pb-1 text-2xs font-medium text-muted-foreground">{children}</p>
}

function StepList({ steps }: { steps: readonly WorkerStep[] }): React.JSX.Element {
  return (
    <ol role="list" aria-label={translate('components.native-chat.workers.steps', 'Steps')}>
      {steps.map((step) => (
        <li key={step.id} className="flex min-h-6 min-w-0 items-center gap-2">
          <NativeChatWorkerDot dot={STEP_DOT[step.state]} />
          <span
            className={cn(
              'min-w-0 truncate',
              step.state === 'running' ? 'text-foreground' : 'text-muted-foreground'
            )}
          >
            {step.text}
          </span>
        </li>
      ))}
    </ol>
  )
}

function WorkerDetail({ detail }: { detail: WorkerRunDetail }): React.JSX.Element {
  return (
    <div className="space-y-2">
      {detail.steps.length > 0 ? (
        <div>
          <SectionLabel>{translate('components.native-chat.workers.steps', 'Steps')}</SectionLabel>
          <StepList steps={detail.steps} />
        </div>
      ) : null}
      {detail.answer ? (
        <div>
          <SectionLabel>
            {translate('components.native-chat.workers.answer', 'Answer')}
          </SectionLabel>
          <div className="scrollbar-sleek max-h-40 overflow-y-auto rounded-lg bg-background/60 px-3 py-2 text-xs text-foreground">
            <NativeChatMarkdown content={detail.answer} variant="compact" />
          </div>
        </div>
      ) : null}
      {detail.steps.length === 0 && !detail.answer ? (
        <p>{translate('components.native-chat.workers.noSteps', 'No steps yet')}</p>
      ) : null}
    </div>
  )
}

/** Mounted only while its row is open, so the transcript is projected for a reader who asked. */
function RosterRunDetail(props: {
  agentId: string
  transcript: SubagentTranscriptSource
  fallback: WorkerRunDetail
}): React.JSX.Element {
  const { session, journalItems, journalSubmissions, journalLatestTurn } = props.transcript
  const { subagentRows } = useNativeChatTranscriptProjection(
    session,
    journalItems,
    journalSubmissions,
    journalLatestTurn
  )
  const rows = subagentRows.get(props.agentId)
  const detail = useMemo(
    () => (rows ? subagentRunDetail(rows, describeToolCall) : props.fallback),
    [rows, props.fallback]
  )
  return (
    <WorkerDetail detail={detail.steps.length > 0 || detail.answer ? detail : props.fallback} />
  )
}

function SubagentItem(props: {
  worker: SubagentWorker
  open: boolean
  onToggle: () => void
  transcript?: SubagentTranscriptSource
  stopping: boolean
  onStop: (taskId: string) => void
}): React.JSX.Element {
  const { worker } = props
  const fallback: WorkerRunDetail = {
    steps: worker.activity
      ? [{ id: `${worker.key}:activity`, text: worker.activity, state: 'running' }]
      : [],
    answer: worker.answer
  }
  const tokens =
    worker.tokens === undefined
      ? null
      : worker.tokens >= 1000
        ? `${(worker.tokens / 1000).toFixed(1)}k`
        : String(worker.tokens)
  return (
    <li>
      <div className="flex min-h-8 items-center gap-1">
        <button
          type="button"
          aria-expanded={props.open}
          onClick={props.onToggle}
          className="flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left outline-none transition-colors duration-(--duration-fast) ease-out-quint hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
        >
          <NativeChatWorkerDot dot={STATE_DOT[worker.state]} />
          <span className="min-w-0 flex-1 truncate font-medium text-foreground">
            {worker.label}
          </span>
          <span className="shrink-0 tabular-nums">
            {[workerStateWord(worker.state), tokens].filter(Boolean).join(' · ')}
          </span>
          <ChevronRight
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0 transition-transform duration-(--duration-fast) ease-out-quint motion-reduce:transition-none',
              props.open && 'rotate-90'
            )}
          />
        </button>
        {worker.tab ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => worker.tab && openSubagentTab(worker.tab)}
          >
            {translate('components.native-chat.workers.openChat', 'Open chat')}
          </Button>
        ) : null}
        {worker.stopId !== null ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label={sayTask('stopTask', { value0: worker.label })}
            disabled={props.stopping}
            onClick={() => worker.stopId !== null && props.onStop(worker.stopId)}
          >
            {sayTask('stop')}
          </Button>
        ) : null}
      </div>
      {props.open ? (
        <div className="mb-1 ml-4 border-l border-border pl-3 pt-1 pb-1">
          {worker.rosterAgentId !== null && props.transcript ? (
            <RosterRunDetail
              agentId={worker.rosterAgentId}
              transcript={props.transcript}
              fallback={fallback}
            />
          ) : (
            <WorkerDetail detail={fallback} />
          )}
        </div>
      ) : null}
    </li>
  )
}

export function NativeChatSubagentsPanel(props: {
  workers: readonly SubagentWorker[]
  transcript?: SubagentTranscriptSource
  stoppingTaskIds: ReadonlySet<string>
  onStop: (taskId?: string) => void
}): React.JSX.Element {
  const [openKeys, setOpenKeys] = useState<ReadonlySet<string>>(new Set())
  return (
    <ul role="list" aria-label={translate('components.native-chat.workers.subagents', 'Subagents')}>
      {props.workers.map((worker) => (
        <SubagentItem
          key={worker.key}
          worker={worker}
          open={openKeys.has(worker.key)}
          onToggle={() =>
            setOpenKeys((current) => {
              const next = new Set(current)
              if (!next.delete(worker.key)) {
                next.add(worker.key)
              }
              return next
            })
          }
          transcript={props.transcript}
          stopping={worker.stopId !== null && props.stoppingTaskIds.has(worker.stopId)}
          onStop={props.onStop}
        />
      ))}
    </ul>
  )
}

function WatchRow({ watch }: { watch: ChatWatch }): React.JSX.Element {
  const condition = [...new Set(watch.conditions.map(researchWatchConditionText))].join(', ')
  const lastCheck = watch.lastCheckedAt
    ? formatUiRelativeTimeFromDate(watch.lastCheckedAt, '')
    : translate('components.native-chat.workers.watch.neverChecked', 'Not checked yet')
  return (
    <li className="px-2 py-1">
      <div className="flex min-h-6 min-w-0 items-center gap-2">
        <NativeChatWorkerDot dot={watch.lastError ? 'failed' : 'watching'} />
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">{watch.target}</span>
        <span className="shrink-0">{watch.host}</span>
      </div>
      <dl className="mt-1 ml-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <dt>{translate('components.native-chat.workers.watch.condition', 'Condition')}</dt>
        <dd className="text-foreground">{condition}</dd>
        <dt>{translate('components.native-chat.workers.watch.lastCheck', 'Last check')}</dt>
        <dd className="text-foreground">{lastCheck}</dd>
        {watch.lastError ? (
          <>
            <dt>{translate('components.native-chat.workers.watch.error', 'Problem')}</dt>
            <dd className="text-destructive">{watch.lastError}</dd>
          </>
        ) : null}
        {watch.lastFired ? (
          <>
            <dt>{translate('components.native-chat.workers.watch.lastEvent', 'Last event')}</dt>
            <dd className="text-foreground">
              {watch.lastFired.evidence || watch.lastFired.condition}
            </dd>
          </>
        ) : null}
      </dl>
    </li>
  )
}

export function NativeChatWatchesPanel({
  watches
}: {
  watches: readonly ChatWatch[]
}): React.JSX.Element {
  return (
    <ul role="list" aria-label={translate('components.native-chat.workers.watches', 'Watches')}>
      {watches.map((watch) => (
        <WatchRow key={watch.id} watch={watch} />
      ))}
    </ul>
  )
}
