import { describe, expect, it } from 'vitest'
import { subagentRosterOf } from './native-chat-worker-chips-test-fixtures'
import type { AgentChildWorkView } from '../../../../shared/agent-status-child-work-view'
import type { NativeChatMessage } from '../../../../shared/native-chat-types'
import type { ResearchRunWatchSummary } from '../../../../shared/research/research-run-agent-status'
import type { NativeChatOrchestrationWorker } from './native-chat-orchestration-workers'
import {
  chatWatches,
  panelSubagents,
  subagentWorkers,
  taskSummary,
  workerChips,
  type ChatWatch
} from './native-chat-worker-chips'
import { subagentRunDetail } from './native-chat-worker-run-detail'

function child(overrides: Partial<AgentChildWorkView>): AgentChildWorkView {
  return {
    id: 'child-1',
    providerId: 'thread-1',
    kind: 'agent',
    state: 'working',
    membership: 'live',
    firstObservedAt: 1,
    observedAt: 2,
    stoppable: true,
    invocation: { invocationId: 'turn-1', generation: 1 },
    ...overrides
  }
}

function tasksView(
  overrides: Partial<Parameters<typeof taskSummary>[0]> = {}
): Parameters<typeof taskSummary>[0] {
  return { show: true, tasks: [], incomplete: false, ...overrides }
}

function watch(overrides: Partial<ResearchRunWatchSummary>): ResearchRunWatchSummary {
  return {
    id: 'w-abc123',
    kind: 'run',
    run: 'exp-1/run-3',
    job: null,
    targetId: null,
    host: 'gpu-1',
    projectPath: '/work/exp-1',
    conditions: ['failed'],
    notify: 'self',
    owner: 'chat session-1',
    message: null,
    state: 'active',
    createdAt: '2026-12-14T00:00:00+00:00',
    endedAt: null,
    lastCheckedAt: null,
    lastError: null,
    fired: [],
    ...overrides
  }
}

const NO_TASKS = { count: 0, atLeast: false, dot: 'working' as const }

describe('worker chips', () => {
  it('draws no chip when nothing is live', () => {
    const subagents = subagentWorkers({
      roster: subagentRosterOf(
        { id: 'a', label: 'Reviewer', state: 'completed' },
        { id: 'b', label: 'Planner', state: 'idle' },
        { id: 'c', label: 'Searcher', state: 'failed' }
      ),
      backgroundTasks: { tasks: [] }
    })
    expect(workerChips({ subagents, tasks: NO_TASKS, watches: [] })).toEqual([])
    expect(
      workerChips({ subagents, tasks: taskSummary(tasksView({ show: false })), watches: [] })
    ).toEqual([])
  })

  it('counts each live kind once, in a fixed order', () => {
    const subagents = subagentWorkers({
      roster: subagentRosterOf(
        { id: 'a', label: 'Reviewer', state: 'working' },
        { id: 'b', label: 'Planner', state: 'working' },
        { id: 'c', label: 'Searcher', state: 'completed' }
      ),
      backgroundTasks: { tasks: [] }
    })
    const tasks = taskSummary(
      tasksView({ children: [child({ id: 'sh', providerId: 'sh', kind: 'command' })] })
    )
    const watches: ChatWatch[] = chatWatches([watch({})], 'session-1')
    expect(workerChips({ subagents, tasks, watches })).toEqual([
      { kind: 'subagents', count: 2, atLeast: false, dot: 'working' },
      { kind: 'tasks', count: 1, atLeast: false, dot: 'working' },
      { kind: 'watches', count: 1, atLeast: false, dot: 'watching' }
    ])
  })

  it('lets a subagent the host and the transcript both name count once, on the host state', () => {
    const workers = subagentWorkers({
      roster: subagentRosterOf({
        id: 'thread-1',
        label: 'Reviewer',
        state: 'working',
        tokens: 1200
      }),
      backgroundTasks: {
        tasks: [],
        children: [
          child({
            state: 'waiting',
            operation: { toolName: 'Read', input: 'a.py', basis: 'open', observedAt: 3 },
            lastMessage: 'Looking at a.py'
          })
        ]
      },
      supportsTaskStop: true
    })
    expect(workers).toHaveLength(1)
    expect(workers[0]).toMatchObject({
      label: 'Reviewer',
      state: 'waiting',
      live: true,
      tokens: 1200,
      rosterAgentId: 'thread-1',
      activity: 'Read a.py',
      answer: 'Looking at a.py',
      stopId: 'thread-1'
    })
    expect(workerChips({ subagents: workers, tasks: NO_TASKS, watches: [] })[0]).toMatchObject({
      count: 1,
      dot: 'waiting'
    })
  })

  it('counts a host agent child that the transcript has not named, and ignores settled ones', () => {
    const workers = subagentWorkers({
      roster: subagentRosterOf({ id: 'other', label: 'Other', state: 'completed' }),
      backgroundTasks: {
        tasks: [],
        children: [
          child({ id: 'live', providerId: 'p-live', name: 'Auditor' }),
          child({ id: 'done', providerId: 'p-done', state: 'done' }),
          child({ id: 'settled', providerId: 'p-settled', membership: 'settled' }),
          child({ id: 'shell', providerId: 'p-shell', kind: 'command' })
        ]
      }
    })
    expect(workers.filter((worker) => worker.live).map((worker) => worker.label)).toEqual([
      'Auditor'
    ])
    expect(workers.find((worker) => worker.label === 'Auditor')?.stopId).toBeNull()
  })

  it('reads an older host that lists tasks only', () => {
    const workers = subagentWorkers({
      backgroundTasks: {
        tasks: [
          { id: 't1', kind: 'agent', description: 'audit_build' },
          { id: 't2', kind: 'command', description: 'sleep 9' }
        ]
      }
    })
    expect(workers).toMatchObject([{ label: 'audit_build', live: true }])
    expect(
      taskSummary(
        tasksView({
          tasks: [
            { id: 't1', kind: 'agent' },
            { id: 't2', kind: 'command', description: 'sleep 9' },
            { id: 't3', kind: 'workflow' }
          ]
        })
      )
    ).toMatchObject({ count: 1 })
  })

  it('counts independent Aster workers by whether they still run', () => {
    const worker = (
      state: NativeChatOrchestrationWorker['state'],
      id: string
    ): NativeChatOrchestrationWorker => ({
      paneKey: `pane-${id}`,
      parentPaneKey: 'parent',
      name: `Worker ${id}`,
      state,
      tab: null,
      activity: state === 'completed' ? 'All done' : 'Bash ls',
      updatedAt: 5
    })
    const workers = subagentWorkers({
      backgroundTasks: { tasks: [] },
      workers: [
        worker('working', 'a'),
        worker('dispatched', 'b'),
        worker('blocked', 'c'),
        worker('completed', 'd'),
        worker('failed', 'e')
      ]
    })
    expect(workers.map((entry) => [entry.label, entry.state, entry.live])).toEqual([
      ['Worker a', 'working', true],
      ['Worker b', 'working', true],
      ['Worker c', 'waiting', true],
      ['Worker d', 'done', false],
      ['Worker e', 'failed', false]
    ])
    expect(workers[3]).toMatchObject({ answer: 'All done', activity: null })
    expect(workerChips({ subagents: workers, tasks: NO_TASKS, watches: [] })[0]).toMatchObject({
      count: 3,
      dot: 'waiting'
    })
  })

  it('keeps the last few settled subagents beside the live ones for their answers', () => {
    const workers = subagentWorkers({
      roster: subagentRosterOf(
        { id: 'a', label: 'Old', state: 'completed', settledAt: 1 },
        { id: 'b', label: 'Newer', state: 'completed', settledAt: 5 },
        { id: 'c', label: 'Newest', state: 'failed', settledAt: 9 },
        { id: 'd', label: 'Middle', state: 'completed', settledAt: 3 },
        { id: 'e', label: 'Live', state: 'working' }
      ),
      backgroundTasks: { tasks: [] }
    })
    expect(panelSubagents(workers).map((worker) => worker.label)).toEqual([
      'Live',
      'Newest',
      'Newer',
      'Middle'
    ])
  })

  it('reports unlisted running work as a floor and watches in need of attention', () => {
    expect(taskSummary(tasksView({ incomplete: true }))).toEqual({
      count: 0,
      atLeast: true,
      dot: 'working'
    })
    expect(
      workerChips({
        subagents: [],
        tasks: taskSummary(tasksView({ incomplete: true })),
        watches: chatWatches([watch({ lastError: 'ssh timed out' })], 'session-1')
      })
    ).toEqual([
      { kind: 'tasks', count: 0, atLeast: true, dot: 'working' },
      { kind: 'watches', count: 1, atLeast: false, dot: 'failed' }
    ])
  })

  it('gives monitors a still dot and a waiting shell the attention dot', () => {
    expect(
      taskSummary(
        tasksView({
          children: [child({ id: 'm', providerId: 'm', kind: 'monitor', state: 'monitoring' })]
        })
      ).dot
    ).toBe('watching')
    expect(
      taskSummary(
        tasksView({
          children: [
            child({ id: 'm', providerId: 'm', kind: 'monitor', state: 'monitoring' }),
            child({ id: 's', providerId: 's', kind: 'command', state: 'waiting' })
          ]
        })
      ).dot
    ).toBe('waiting')
    expect(
      taskSummary(tasksView({ children: [child({ kind: 'command', state: 'unverifiable' })] }))
        .count
    ).toBe(0)
  })
})

describe('chat watches', () => {
  it('keeps the active watches that wake this chat, with their last check and last event', () => {
    const mine = watch({
      id: 'w-mine01',
      lastCheckedAt: '2026-12-14T01:00:00+00:00',
      fired: [
        {
          condition: 'loss < 0.3',
          implicit: false,
          firedAt: '2026-12-14T00:30:00+00:00',
          evidence: 'loss 0.28 at step 4000',
          delivery: {
            state: 'delivered',
            attempts: 1,
            lastAttemptAt: null,
            deliveredAt: null,
            detail: null
          }
        }
      ]
    })
    const found = chatWatches(
      [
        mine,
        watch({ id: 'w-other1', owner: 'chat session-2' }),
        watch({ id: 'w-term01', owner: 'terminal term_ab12' }),
        watch({ id: 'w-none01', owner: null, notify: 'none' }),
        watch({ id: 'w-done01', state: 'done' }),
        watch({ id: 'w-prefix', owner: 'chat session-10' })
      ],
      'session-1'
    )
    expect(found).toEqual([
      {
        id: 'w-mine01',
        target: 'exp-1/run-3',
        host: 'gpu-1',
        conditions: ['failed'],
        lastCheckedAt: '2026-12-14T01:00:00+00:00',
        lastError: null,
        message: null,
        lastFired: {
          condition: 'loss < 0.3',
          firedAt: '2026-12-14T00:30:00+00:00',
          evidence: 'loss 0.28 at step 4000'
        }
      }
    ])
  })
})

describe('subagent run detail', () => {
  const row = (message: Partial<NativeChatMessage> & Pick<NativeChatMessage, 'id' | 'role'>) => ({
    message: { blocks: [], timestamp: 1, source: 'transcript' as const, ...message },
    turnKey: 't1'
  })

  it('lists its newest steps and ends on its last words', () => {
    const detail = subagentRunDetail(
      [
        row({
          id: 'r1',
          role: 'tool',
          blocks: [
            { type: 'tool-call', name: 'Read', input: { file_path: 'a.py' }, callId: 'c1' },
            { type: 'tool-result', output: 'ok', callId: 'c1' },
            { type: 'tool-call', name: 'Bash', input: { command: 'pytest' }, callId: 'c2' },
            { type: 'tool-result', output: 'boom', callId: 'c2', isError: true },
            {
              type: 'tool-call',
              name: 'Grep',
              input: { pattern: 'x' },
              callId: 'c3',
              state: 'running'
            }
          ]
        }),
        row({ id: 'r2', role: 'assistant', blocks: [{ type: 'text', text: 'Working on it' }] }),
        row({
          id: 'r3',
          role: 'assistant',
          blocks: [{ type: 'text', text: 'Found the bug in a.py' }]
        })
      ],
      (call) => call.name
    )
    expect(detail.steps.map((step) => [step.text, step.state])).toEqual([
      ['Read', 'done'],
      ['Bash', 'failed'],
      ['Grep', 'running']
    ])
    expect(detail.answer).toBe('Found the bug in a.py')
  })

  it('shows only the newest steps and no answer before it speaks', () => {
    const blocks = Array.from({ length: 10 }, (_, index) => ({
      type: 'tool-call' as const,
      name: `Tool${index}`,
      input: {},
      callId: `c${index}`,
      state: 'completed' as const
    }))
    const detail = subagentRunDetail(
      [row({ id: 'r', role: 'tool', blocks })],
      (call) => call.name,
      3
    )
    expect(detail.steps.map((step) => step.text)).toEqual(['Tool7', 'Tool8', 'Tool9'])
    expect(detail.answer).toBeNull()
  })
})
