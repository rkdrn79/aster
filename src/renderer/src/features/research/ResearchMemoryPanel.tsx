import { useCallback, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import type { ResearchMemoryList } from '../../../../shared/research/research-memory'
import { useChatCardPoll } from './chat-cards/use-chat-card-poll'
import { useResearchChatCardStore } from './chat-cards/research-chat-card-store'
import { HistoryMemoryRow, RememberedMemoryRow, WaitingMemoryRow } from './ResearchMemoryRows'
import { researchErrorText } from './research-error-text'
import {
  researchRecordsPollMs,
  researchRecordsReachable,
  type ResearchRecordsOwner
} from './research-host-records'
import { listResearchMemory } from './research-memory-actions'
import { useResearchPanelHost } from './research-panel-host'
import { ResearchPanelToolbar } from './ResearchPanelToolbar'
import { RAISED_CARD, SECTION_TITLE } from './research-surface-classes'
import { selectResearchWorkspaceContext } from './research-workspace-context'

const MEMORY_POLL_MS = 15_000
const HISTORY_SHOWN = 30

type MemoryRead = { list: ResearchMemoryList | null; problem: string | null }

function Section({
  title,
  count,
  children
}: {
  title: string
  count: number
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="space-y-1">
      <h3 className={`${SECTION_TITLE} flex items-baseline gap-2 px-1`}>
        {title}
        <span className="text-xs font-normal tabular-nums text-muted-foreground">{count}</span>
      </h3>
      <ul className={`${RAISED_CARD} divide-y divide-foreground/6 px-4`}>{children}</ul>
    </section>
  )
}

function Body({
  list,
  owner
}: {
  list: ResearchMemoryList
  owner: ResearchRecordsOwner
}): React.JSX.Element {
  const waiting = list.records.filter(
    (record) => record.state === 'pending' || record.state === 'deferred'
  )
  const remembered = list.records
    .filter((record) => record.state === 'approved' && !record.retired)
    .sort((left, right) => Number(right.pinned) - Number(left.pinned))
  const history = list.records.filter((record) => record.retired)
  return (
    <div className="space-y-5">
      {waiting.length ? (
        <Section
          title={translate('research.memory.waiting', 'Waiting for you')}
          count={waiting.length}
        >
          {waiting.map((record) => (
            <WaitingMemoryRow
              key={record.id}
              record={record}
              replaced={list.records.find((other) => other.id === record.replaces) ?? null}
              owner={owner}
            />
          ))}
        </Section>
      ) : null}
      <Section
        title={translate('research.memory.remembered', 'Remembered')}
        count={remembered.length}
      >
        {remembered.length ? (
          remembered.map((record) => (
            <RememberedMemoryRow key={record.id} record={record} owner={owner} />
          ))
        ) : (
          <li className="py-3 text-xs text-muted-foreground">
            {translate(
              'research.memory.empty',
              'Nothing yet. Agents propose dead ends, server facts, lessons and decisions as they work.'
            )}
          </li>
        )}
      </Section>
      {history.length ? (
        <details className="group space-y-1">
          <summary
            className={`${SECTION_TITLE} flex cursor-pointer items-baseline gap-2 px-1 select-none`}
          >
            {translate('research.memory.history', 'History')}
            <span className="text-xs font-normal tabular-nums text-muted-foreground">
              {history.length}
            </span>
          </summary>
          <ul className={`${RAISED_CARD} divide-y divide-foreground/6 px-4`}>
            {history.slice(0, HISTORY_SHOWN).map((record) => (
              <HistoryMemoryRow key={`${record.id}.r${record.revision}`} record={record} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}

/**
 * The project's reviewed memory beside the chat: what waits for the person, what is remembered
 * (pin, reword, keep, retire), and what left. It reads and writes through the harness as the person.
 */
export function ResearchMemoryPanel(): React.JSX.Element {
  const context = useAppStore(useShallow(selectResearchWorkspaceContext))
  const tick = useResearchChatCardStore((state) => state.refreshTick)
  const { workspaceId, workspacePath, hostId } = context
  const owner = useMemo<ResearchRecordsOwner | null>(
    () =>
      hostId && workspaceId && workspacePath && researchRecordsReachable(hostId)
        ? { hostId, workspaceId, workspacePath }
        : null,
    [hostId, workspaceId, workspacePath]
  )
  // Why a state, not a kept list: a server that is not connected, or a read that failed, says so
  // quietly instead of showing an empty or stale list.
  const read = useCallback(
    (): Promise<MemoryRead> =>
      owner
        ? listResearchMemory(owner, 'all').then(
            (list) => ({ list, problem: null }),
            (cause: unknown) => ({ list: null, problem: researchErrorText(cause) })
          )
        : Promise.resolve({ list: null, problem: null }),
    [owner]
  )
  const polled = useChatCardPoll(
    owner ? read : null,
    researchRecordsPollMs(hostId ?? 'local', MEMORY_POLL_MS),
    tick
  )
  const list = polled?.list ?? null
  const counts = list?.counts
  const summary = useMemo(
    () =>
      counts
        ? translate('research.memory.counts', '{{approved}} remembered · {{pending}} waiting', {
            approved: counts.approved,
            pending: counts.pending + counts.deferred
          })
        : null,
    [counts]
  )
  const inPanel = useResearchPanelHost() !== null
  const intro = translate(
    'research.memory.intro',
    'Reviewed facts agents carry between sessions. You decide what stays.'
  )
  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      {inPanel ? (
        // Why no header: the tab names the panel; the counts sit in its tab bar.
        <>
          <h2 className="sr-only">{translate('research.memory.title', 'Project memory')}</h2>
          <ResearchPanelToolbar order={10}>
            <span className="px-1 text-xs tabular-nums text-muted-foreground" title={intro}>
              {summary ?? intro}
            </span>
          </ResearchPanelToolbar>
        </>
      ) : (
        <header className="space-y-0.5">
          <h2 className="text-sm font-medium">
            {translate('research.memory.title', 'Project memory')}
          </h2>
          <p className="text-xs tabular-nums text-muted-foreground">{summary ?? intro}</p>
        </header>
      )}
      {!owner ? (
        <p role="status" className="text-sm text-muted-foreground">
          {translate(
            'research.memory.remote',
            'This project lives on another machine. Ask the agent to list its memory.'
          )}
        </p>
      ) : polled?.problem ? (
        <p role="status" className="text-sm text-muted-foreground">
          {polled.problem}
        </p>
      ) : list ? (
        <Body list={list} owner={owner} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {translate('research.memory.loading', 'Reading project memory…')}
        </p>
      )}
    </div>
  )
}
