// Why: with the desktop gone, a Run it carried to another server reports nothing until it comes
// back (docs/ASTER-MAC-OFF.md D6). The chats watching it are told once, so the agent moves on.
import { describe, expect, it, vi } from 'vitest'
import type { ResearchWatch } from '../../../shared/research/research-run-watch'
import type { ResearchWatchRuntime } from '../research-run-watch-delivery'
import { buildResearchInboxItem } from './research-inbox-items'
import { notePausedRemoteRun } from './research-remote-run-paused-note'

const WORKTREE = 'repo-1::/work/lora'

function watch(id: string, runId: string, projectPath: string, handle: string): ResearchWatch {
  const at = '2026-12-15T01:00:00.000Z'
  const cursor = { offset: 0, size: null, mtimeMs: null }
  return {
    kind: 'run',
    id,
    createdAt: at,
    conditions: ['exit'],
    notify: 'self',
    message: null,
    owner: { terminalHandle: handle, paneKey: null, agentSessionId: null },
    state: 'active',
    endedAt: null,
    logCursor: cursor,
    lastProgressAt: at,
    lastCheckedAt: at,
    lastError: null,
    fired: [],
    run: { targetId: null, hostLabel: null, projectPath, experiment: 'main', runId },
    metricsCursor: cursor,
    lastMetrics: null,
    runState: null
  }
}

function terminalRuntime() {
  const sendTerminalAgentPrompt = vi.fn(async (_handle: string, _text: string) => ({}))
  const runtime: ResearchWatchRuntime = {
    getTerminalAgentStatus: async () => ({ isRunningAgent: true, status: 'idle' }),
    waitForTerminal: async () => ({ satisfied: true }),
    sendTerminalAgentPrompt,
    resolveTerminalPane: () => {
      throw new Error('no pane')
    },
    dispatchPluginNotification: async () => ({ delivered: false })
  }
  return { runtime, sendTerminalAgentPrompt }
}

describe('the paused Run note', () => {
  it('tells each chat watching that Run in that project, and no other', async () => {
    const item = buildResearchInboxItem(
      'remote-run-paused',
      { worktreeId: WORKTREE, projectName: 'lora' },
      {
        key: 'main/far-1',
        ref: { run: 'main/far-1', server: 'Beta' },
        title: 'main/far-1 on Beta',
        at: '2026-12-15T02:00:00.000Z',
        record: { run: 'main/far-1', server: 'Beta' }
      }
    )
    if (item?.kind !== 'remote-run-paused') {
      throw new Error('item did not build')
    }
    const { runtime, sendTerminalAgentPrompt } = terminalRuntime()
    await notePausedRemoteRun(runtime, item, [
      watch('w-aaaaaa01', 'far-1', '/work/lora', 'term-1'),
      // The same chat twice is told once.
      watch('w-aaaaaa02', 'far-1', '/work/lora', 'term-1'),
      watch('w-aaaaaa03', 'other', '/work/lora', 'term-2'),
      watch('w-aaaaaa04', 'far-1', '/work/elsewhere', 'term-3')
    ])
    expect(sendTerminalAgentPrompt).toHaveBeenCalledOnce()
    const [handle, text] = sendTerminalAgentPrompt.mock.calls[0] ?? []
    expect(handle).toBe('term-1')
    expect(text).toContain('main/far-1 runs on Beta')
    expect(text).toContain('Do not wait for it')
  })
})
