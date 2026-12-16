import { useCallback, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Clipboard, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import type {
  ResearchMemoryList,
  ResearchMemoryRecord
} from '../../../../shared/research/research-memory'
import { useChatCardPoll } from './chat-cards/use-chat-card-poll'
import { useResearchChatCardStore } from './chat-cards/research-chat-card-store'
import { HistoryMemoryRow, RememberedMemoryRow, WaitingMemoryRow } from './ResearchMemoryRows'
import { researchErrorText } from './research-error-text'
import {
  isResearchHostOffline,
  researchRecordsPollMs,
  researchRecordsReachable,
  type ResearchRecordsOwner
} from './research-host-records'
import { memoryRecordMatches, memoryRecordsMarkdown } from './research-memory-copy'
import { listResearchMemory } from './research-memory-actions'
import { useResearchPanelHost, useResearchPanelMenuItems } from './research-panel-host'
import { ResearchPanelToolbar } from './ResearchPanelToolbar'
import { copyTextWithToast, saveTextWithToast } from './research-save-to-computer'
import { RAISED_CARD, SECTION_TITLE } from './research-surface-classes'
import { selectResearchWorkspaceContext } from './research-workspace-context'

const MEMORY_POLL_MS = 15_000
const HISTORY_SHOWN = 30
/** The filter appears once the list is long enough to need one. */
const FILTER_FROM = 8

type MemoryRead = { list: ResearchMemoryList | null; problem: string | null; offline: boolean }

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

/** The records in the three groups the panel shows, newest history first. */
function groupRecords(records: readonly ResearchMemoryRecord[]): {
  waiting: ResearchMemoryRecord[]
  remembered: ResearchMemoryRecord[]
  history: ResearchMemoryRecord[]
} {
  return {
    waiting: records.filter((record) => record.state === 'pending' || record.state === 'deferred'),
    remembered: records
      .filter((record) => record.state === 'approved' && !record.retired)
      .sort((left, right) => Number(right.pinned) - Number(left.pinned)),
    history: records
      .filter((record) => record.retired)
      .sort((left, right) =>
        (right.retired?.at ?? right.updatedAt).localeCompare(left.retired?.at ?? left.updatedAt)
      )
  }
}

function Body({
  list,
  owner,
  query
}: {
  list: ResearchMemoryList
  owner: ResearchRecordsOwner
  query: string
}): React.JSX.Element {
  const [allHistory, setAllHistory] = useState(false)
  const matching = query.trim()
    ? list.records.filter((record) => memoryRecordMatches(record, query))
    : list.records
  const { waiting, remembered, history } = groupRecords(matching)
  const searching = query.trim().length > 0
  const shownHistory = allHistory || searching ? history : history.slice(0, HISTORY_SHOWN)
  if (searching && matching.length === 0) {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        {translate('research.memory.noMatch', 'No memory matches “{{query}}”', {
          query: query.trim()
        })}
      </p>
    )
  }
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
      {searching && remembered.length === 0 ? null : (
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
      )}
      {history.length ? (
        <details className="group space-y-1" open={searching || undefined}>
          <summary
            className={`${SECTION_TITLE} flex cursor-pointer items-baseline gap-2 px-1 select-none`}
          >
            {translate('research.memory.history', 'History')}
            <span className="text-xs font-normal tabular-nums text-muted-foreground">
              {history.length}
            </span>
          </summary>
          <ul className={`${RAISED_CARD} divide-y divide-foreground/6 px-4`}>
            {shownHistory.map((record) => (
              <HistoryMemoryRow key={`${record.id}.r${record.revision}`} record={record} />
            ))}
          </ul>
          {history.length > shownHistory.length ? (
            <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
              {translate(
                'research.memory.historyShown',
                'Showing the latest {{shown}} of {{total}}',
                {
                  shown: shownHistory.length,
                  total: history.length
                }
              )}
              <Button size="xs" variant="ghost" onClick={() => setAllHistory(true)}>
                {translate('research.memory.historyAll', 'Show all')}
              </Button>
            </p>
          ) : null}
        </details>
      ) : null}
    </div>
  )
}

/** Three quiet bars where the list will land, so the panel does not jump when the read arrives. */
function MemorySkeleton(): React.JSX.Element {
  return (
    <div role="status" aria-busy="true" className="space-y-2">
      <span className="sr-only">
        {translate('research.memory.loading', 'Reading project memory…')}
      </span>
      <div className="h-4 w-24 animate-pulse rounded bg-muted motion-reduce:animate-none" />
      <div className={`${RAISED_CARD} space-y-3 px-4 py-3`}>
        {[0, 1, 2].map((row) => (
          <div key={row} className="space-y-1.5">
            <div className="h-3.5 w-full animate-pulse rounded bg-muted motion-reduce:animate-none" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-muted/70 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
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
            (list) => ({ list, problem: null, offline: false }),
            (cause: unknown) => ({
              list: null,
              problem: researchErrorText(cause),
              offline: isResearchHostOffline(cause)
            })
          )
        : Promise.resolve({ list: null, problem: null, offline: false }),
    [owner]
  )
  const polled = useChatCardPoll(
    owner ? read : null,
    researchRecordsPollMs(hostId ?? 'local', MEMORY_POLL_MS),
    tick
  )
  const list = polled?.list ?? null
  const counts = list?.counts
  const [query, setQuery] = useState('')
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
  const remembered = useMemo(() => (list ? groupRecords(list.records).remembered : []), [list])
  const copyAll = (): void =>
    void copyTextWithToast(
      memoryRecordsMarkdown(translate('research.memory.title', 'Project memory'), remembered),
      'Markdown'
    )
  const saveAll = (): void =>
    void saveTextWithToast(
      memoryRecordsMarkdown(translate('research.memory.title', 'Project memory'), remembered),
      'project-memory.md',
      'text/markdown;charset=utf-8'
    )
  // Why the tab's ⋯ menu: the panel has no room for a row of its own.
  useResearchPanelMenuItems([
    {
      id: 'copy-all',
      label: translate('research.memory.copyAll', 'Copy remembered as Markdown'),
      icon: Clipboard,
      disabled: remembered.length === 0,
      onSelect: copyAll
    },
    {
      id: 'save-all',
      label: translate('research.memory.saveAll', 'Save remembered as Markdown…'),
      icon: FileText,
      disabled: remembered.length === 0,
      onSelect: saveAll
    }
  ])
  const filter =
    list && list.records.length >= FILTER_FROM ? (
      <label className="flex items-center">
        <span className="sr-only">{translate('research.memory.filter', 'Filter memory')}</span>
        <Input
          type="search"
          density="compact"
          value={query}
          placeholder={translate('research.memory.filterPlaceholder', 'Filter')}
          className="h-6 w-28"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query) {
              // Why: Esc clears what was typed, as in a search field.
              event.preventDefault()
              setQuery('')
            }
          }}
        />
      </label>
    ) : null
  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      {inPanel ? (
        // Why no header: the tab names the panel; the counts sit in its tab bar.
        <>
          <h2 className="sr-only">{translate('research.memory.title', 'Project memory')}</h2>
          <ResearchPanelToolbar order={10}>
            {filter}
            <span className="px-1 text-xs tabular-nums text-muted-foreground" title={intro}>
              {summary ?? intro}
            </span>
          </ResearchPanelToolbar>
        </>
      ) : (
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-medium">
              {translate('research.memory.title', 'Project memory')}
            </h2>
            <p className="text-xs tabular-nums text-muted-foreground">{summary ?? intro}</p>
          </div>
          {filter}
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
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
        >
          <span>{polled.problem}</span>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => useResearchChatCardStore.getState().refreshSources()}
          >
            {translate('research.memory.retry', 'Try again')}
          </Button>
        </div>
      ) : list ? (
        <Body list={list} owner={owner} query={query} />
      ) : (
        <MemorySkeleton />
      )}
    </div>
  )
}
