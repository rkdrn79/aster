// @vitest-environment happy-dom

import '@testing-library/jest-dom/vitest'

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentSessionCancelResult } from '../../../../shared/agent-session-wire'
import type { AgentChildWorkView } from '../../../../shared/agent-status-child-work-view'
import { structuredSessionBackgroundTasksView } from '../../../../shared/structured-session-background-tasks-view'
import { NativeChatStructuredSessionStatus } from './NativeChatStructuredSessionStatus'

vi.mock('./use-structured-session-child-row-context', () => ({
  useStructuredSessionChildRowContext: () => undefined
}))

afterEach(cleanup)

function helper(invocation: AgentChildWorkView['invocation']): AgentChildWorkView {
  return {
    id: 'helper',
    providerId: 'thread-helper',
    kind: 'agent',
    description: 'audit_build',
    state: 'working',
    membership: 'live',
    firstObservedAt: Date.now() - 65_000,
    observedAt: Date.now() - 1_000,
    stoppable: true,
    invocation
  }
}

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

describe('NativeChatStructuredSessionStatus', () => {
  it("offers Stop again on a helper's next run, which reuses the stopped run's row id", async () => {
    let finish: (result: AgentSessionCancelResult) => void = () => {}
    const stopBackgroundTask = vi.fn(
      () => new Promise<AgentSessionCancelResult>((resolve) => (finish = resolve))
    )
    const statusFor = (children: AgentChildWorkView[]) => (
      <NativeChatStructuredSessionStatus
        sessionId="session-1"
        paneKey="pane-1"
        isVisible
        backgroundTasks={structuredSessionBackgroundTasksView(
          { state: 'monitoring', supportsTaskStop: true, children },
          null
        )}
        stopBackgroundTask={stopBackgroundTask}
      />
    )
    const { rerender } = render(statusFor([helper({ invocationId: 'turn-1', generation: 1 })]))
    // A subagent is the subagents chip's: its panel holds the Stop, not a second row of counts.
    expect(document.querySelector('[data-native-chat-background-tasks]')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: /1 subagent/ }))
    fireEvent.click(screen.getByLabelText('Stop audit_build'))
    await act(async () => finish({ cancelled: true }))
    expect(screen.getByLabelText('Stop audit_build')).toBeDisabled()

    // The helper's next run, with no render between: same provider id, a new invocation.
    rerender(statusFor([helper({ invocationId: 'turn-2', generation: 2 })]))
    expect(screen.getByLabelText('Stop audit_build')).toBeEnabled()
  })

  it('draws one row: the chips, with the strip folded into them until its list is opened', async () => {
    const status = (
      <NativeChatStructuredSessionStatus
        sessionId="session-1"
        paneKey="pane-1"
        isVisible
        backgroundTasks={structuredSessionBackgroundTasksView(
          {
            state: 'monitoring',
            supportsTaskStop: true,
            children: [helper({ invocationId: 'turn-1', generation: 1 }), shell()]
          },
          null
        )}
        stopBackgroundTask={vi.fn(async () => ({ cancelled: true }))}
      />
    )
    render(status)
    const row = await screen.findByLabelText('1 subagent · 1 background task')
    // The older "1 agent · 1 shell" strip is not drawn beside it.
    expect(row.querySelectorAll('button')).toHaveLength(2)
    expect(screen.queryByText(/1 agent/)).toBeNull()
    expect(document.querySelector('[data-native-chat-background-tasks]')).toBeNull()

    // The tasks chip opens the strip's list, where each task has its own Stop.
    const tasks = screen.getByRole('button', { name: /1 background task/ })
    fireEvent.click(tasks)
    const list = document.querySelector<HTMLElement>('[data-native-chat-background-tasks]')
    if (!list) {
      throw new Error('the tasks list was not drawn')
    }
    expect(tasks).toHaveAttribute('aria-expanded', 'true')
    expect(within(list).queryByRole('button', { expanded: false })).toBeNull()
    expect(within(list).getByLabelText('Stop sleep 180')).toBeEnabled()
    expect(tasks.getAttribute('aria-controls')).toBe(list.querySelector('[id]')?.id)

    fireEvent.click(tasks)
    expect(document.querySelector('[data-native-chat-background-tasks]')).toBeNull()
  })

  it('keeps the strip header when only it holds the Stop a host offers', () => {
    // Only an untargeted Stop, and no tasks chip to open the list that holds it.
    render(
      <NativeChatStructuredSessionStatus
        sessionId="session-1"
        paneKey="pane-1"
        isVisible
        backgroundTasks={structuredSessionBackgroundTasksView(
          {
            state: 'monitoring',
            supportsTaskStop: false,
            children: [helper({ invocationId: 'turn-1', generation: 1 })]
          },
          null
        )}
        stopBackgroundTask={vi.fn(async () => ({ cancelled: true }))}
      />
    )
    const strip = document.querySelector<HTMLElement>('[data-native-chat-background-tasks]')
    if (!strip) {
      throw new Error('background task strip was not rendered')
    }
    fireEvent.click(within(strip).getByRole('button', { expanded: false }))
    expect(screen.getByLabelText('Stop background tasks')).toBeEnabled()
  })
})
