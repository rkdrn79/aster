// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentChildWorkView } from '../../../../shared/agent-status-child-work-view'
import type { ResearchRunWatchSummary } from '../../../../shared/research/research-run-agent-status'
import { subagentRosterOf } from './native-chat-worker-chips-test-fixtures'
import { structuredSessionBackgroundTasksView } from '../../../../shared/structured-session-background-tasks-view'

const mocks = vi.hoisted(() => ({ callRuntimeRpc: vi.fn() }))
vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: mocks.callRuntimeRpc }))

import { NativeChatWorkerChips } from './NativeChatWorkerChips'
import {
  forgetResearchHostWorkers,
  noteResearchHostWorkers
} from '@/features/research/research-host-workers'
import type { ResearchWorkerEntry } from '../../../../shared/research/research-inbox'
type OpenKind = 'subagents' | 'watches'

const roster = subagentRosterOf({
  id: 'agent-1',
  label: 'Reviewer',
  state: 'working',
  tokens: 2400
})

function shell(): AgentChildWorkView {
  return {
    id: 'shell-1',
    providerId: 'shell-1',
    kind: 'command',
    description: 'sleep 180',
    state: 'working',
    membership: 'live',
    firstObservedAt: Date.now() - 5_000,
    observedAt: Date.now(),
    stoppable: true,
    invocation: { invocationId: 'turn-1', generation: 1 }
  }
}

function watchSummary(overrides: Partial<ResearchRunWatchSummary> = {}): ResearchRunWatchSummary {
  return {
    id: 'w-abc123',
    kind: 'run',
    run: 'exp-1/run-3',
    job: null,
    targetId: null,
    host: 'gpu-1',
    projectPath: '/work/exp-1',
    conditions: ['loss < 0.3', 'failed'],
    notify: 'self',
    owner: 'chat session-1',
    message: null,
    state: 'active',
    createdAt: '2026-12-14T00:00:00+00:00',
    endedAt: null,
    lastCheckedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    lastError: null,
    fired: [],
    ...overrides
  }
}

function Harness(
  props: Partial<React.ComponentProps<typeof NativeChatWorkerChips>> & {
    initialOpen?: OpenKind | null
  }
): React.JSX.Element {
  const [open, setOpen] = useState<OpenKind | null>(props.initialOpen ?? null)
  return (
    <NativeChatWorkerChips
      sessionId="session-1"
      paneKey="pane-1"
      target={{ kind: 'local' }}
      isVisible
      backgroundTasks={structuredSessionBackgroundTasksView(null, null)}
      supportsTaskStop
      stoppingTaskIds={new Set()}
      onStop={vi.fn()}
      tasksExpanded={false}
      onToggleTasks={vi.fn()}
      openKind={open}
      onOpenKindChange={setOpen}
      {...props}
    />
  )
}

beforeEach(() => {
  mocks.callRuntimeRpc.mockResolvedValue({ watches: [] })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  forgetResearchHostWorkers()
})

function hostWorker(overrides: Partial<ResearchWorkerEntry>): ResearchWorkerEntry {
  return {
    id: 'row-1',
    kind: 'art-director',
    state: 'working',
    worktreeId: 'wt-1',
    label: 'Art director · fig-teaser',
    startedAt: '2026-12-18T01:00:00.000Z',
    endedAt: null,
    startedBy: 'agent',
    chat: { sessionId: 'critic-1', provider: 'codex' },
    detail: null,
    parentSessionId: 'session-1',
    target: '.aster/figures/fig-teaser',
    ...overrides
  }
}

describe('NativeChatWorkerChips', () => {
  it('draws nothing when no subagent, task or watch is live', async () => {
    const { container } = render(<Harness />)
    await waitFor(() => expect(mocks.callRuntimeRpc).toHaveBeenCalled())
    expect(container.querySelector('[data-native-chat-worker-chips]')).toBeNull()
  })

  it('names the live work in one row, with a chip and a dot for each kind', async () => {
    mocks.callRuntimeRpc.mockResolvedValue({ watches: [watchSummary()] })
    render(
      <Harness
        subagentRoster={roster}
        backgroundTasks={structuredSessionBackgroundTasksView(
          { state: 'monitoring', supportsTaskStop: true, children: [shell()] },
          null
        )}
      />
    )
    const row = await screen.findByLabelText('1 subagent · 1 background task · 1 watch')
    expect(row.querySelectorAll('button')).toHaveLength(3)
    expect(screen.getByRole('button', { name: /1 subagent/ })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    expect(row.querySelectorAll('[aria-hidden="true"].rounded-full')).toHaveLength(3)
    expect(mocks.callRuntimeRpc).toHaveBeenCalledWith(
      { kind: 'local' },
      'researchRun.watchList',
      {},
      expect.anything()
    )
  })

  it('opens a watch with its condition and last check, and closes it again', async () => {
    mocks.callRuntimeRpc.mockResolvedValue({
      watches: [
        watchSummary(),
        watchSummary({ id: 'w-other1', owner: 'chat session-2', run: 'exp-9/run-1' })
      ]
    })
    render(<Harness />)
    const chip = await screen.findByRole('button', { name: /1 watch/ })
    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('exp-1/run-3')).toBeInTheDocument()
    expect(screen.getByText('loss < 0.3, if it fails')).toBeInTheDocument()
    expect(screen.getByText('5 minutes ago')).toBeInTheDocument()
    expect(screen.queryByText('exp-9/run-1')).toBeNull()
    fireEvent.click(chip)
    expect(screen.queryByText('exp-1/run-3')).toBeNull()
  })

  it('says when a watch has not been checked yet and shows its problem', async () => {
    mocks.callRuntimeRpc.mockResolvedValue({
      watches: [watchSummary({ lastCheckedAt: null, lastError: 'ssh timed out' })]
    })
    render(<Harness initialOpen="watches" />)
    expect(await screen.findByText('Not checked yet')).toBeInTheDocument()
    expect(screen.getByText('ssh timed out')).toBeInTheDocument()
  })

  it('opens a subagent to its steps and answer, drawn from what the host reports', async () => {
    render(
      <Harness
        subagentRoster={roster}
        backgroundTasks={structuredSessionBackgroundTasksView(
          {
            state: 'monitoring',
            supportsTaskStop: true,
            children: [
              {
                ...shell(),
                id: 'agent-child',
                providerId: 'agent-1',
                kind: 'agent',
                lastMessage: 'Two files need a rename',
                operation: { toolName: 'Grep', input: 'TODO', basis: 'open', observedAt: 1 }
              }
            ]
          },
          null
        )}
      />
    )
    fireEvent.click(await screen.findByRole('button', { name: /1 subagent/ }))
    const row = screen.getByRole('button', { name: /^Reviewer/ })
    expect(row).toHaveTextContent('Working · 2.4k')
    fireEvent.click(row)
    expect(screen.getByText('Grep TODO')).toBeInTheDocument()
    expect(screen.getByText('Two files need a rename')).toBeInTheDocument()
    expect(screen.getByLabelText('Stop Reviewer')).toBeEnabled()
  })

  it('counts shells without the agents, and the tasks chip opens the strip list instead of a second one', async () => {
    const onToggleTasks = vi.fn()
    render(
      <Harness
        onToggleTasks={onToggleTasks}
        tasksExpanded
        backgroundTasks={structuredSessionBackgroundTasksView(
          {
            state: 'monitoring',
            supportsTaskStop: true,
            children: [shell(), { ...shell(), id: 'a', providerId: 'a', kind: 'agent' }]
          },
          null
        )}
      />
    )
    const tasks = await screen.findByRole('button', { name: /1 background task/ })
    expect(tasks).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /1 subagent/ })).toBeInTheDocument()
    fireEvent.click(tasks)
    expect(onToggleTasks).toHaveBeenCalledOnce()
    expect(screen.queryByText('sleep 180')).toBeNull()
  })

  it('hands the strip to the row: folded when a tasks chip opens it, alone when nothing is live', async () => {
    const renderTasks = vi.fn(
      (_strip: { chips: boolean; hasTasksChip: boolean; listId: string }) => null
    )
    const { rerender } = render(<Harness renderTasks={renderTasks} />)
    await waitFor(() => expect(mocks.callRuntimeRpc).toHaveBeenCalled())
    expect(renderTasks).toHaveBeenLastCalledWith(
      expect.objectContaining({ chips: false, hasTasksChip: false })
    )

    rerender(
      <Harness
        renderTasks={renderTasks}
        tasksExpanded
        backgroundTasks={structuredSessionBackgroundTasksView(
          { state: 'monitoring', supportsTaskStop: true, children: [shell()] },
          null
        )}
      />
    )
    const tasks = await screen.findByRole('button', { name: /1 background task/ })
    const last = renderTasks.mock.lastCall?.[0]
    expect(renderTasks).toHaveBeenLastCalledWith(
      expect.objectContaining({ chips: true, hasTasksChip: true })
    )
    expect(tasks).toHaveAttribute('aria-controls', last?.listId)
  })

  it('counts the art director its host started for this chat as a subagent, by its figure', async () => {
    noteResearchHostWorkers({ hostId: 'ssh:gpu-server', workspaceId: 'wt-1' }, [
      hostWorker({}),
      // Another chat's art director, and one at rest between rounds: neither holds this chip.
      hostWorker({
        id: 'row-2',
        chat: { sessionId: 'critic-2', provider: 'codex' },
        parentSessionId: 'session-2'
      }),
      hostWorker({
        id: 'row-3',
        chat: { sessionId: 'critic-3', provider: 'codex' },
        state: 'idle',
        target: '.aster/figures/fig-method'
      })
    ])
    render(<Harness />)
    fireEvent.click(await screen.findByRole('button', { name: /1 subagent/ }))
    expect(screen.getByRole('button', { name: /^Art director · fig-teaser/ })).toHaveTextContent(
      'Working'
    )
    // The one at rest is still there to read, under the live one.
    expect(screen.getByRole('button', { name: /^Art director · fig-method/ })).toHaveTextContent(
      'Done'
    )
  })

  it('draws a panel at the 10px radius token, flat, with the shared easing', async () => {
    render(<Harness initialOpen="subagents" subagentRoster={roster} />)
    const chip = await screen.findByRole('button', { name: /1 subagent/ })
    const panel = document.getElementById(chip.getAttribute('aria-controls') ?? '')
    expect(panel?.className).toContain('rounded-lg')
    expect(panel?.className).not.toContain('rounded-2xl')
    expect(chip.className).toContain('ease-out-quint')
    expect(chip.className).toContain('duration-(--duration-fast)')
    expect(chip.className).not.toContain('cubic-bezier')
  })
})
