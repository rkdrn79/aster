/** Claude Code transcript lines for the token ledger tests, shaped like what the CLI writes. */

type Usage = { input?: number; cacheRead?: number; cacheWrite?: number; output?: number }

export const T0 = Date.parse('2026-11-30T10:00:00.000Z')

export function at(minutes: number): string {
  return new Date(T0 + minutes * 60_000).toISOString()
}

export function assistantLine(options: {
  id: string
  minutes: number
  usage: Usage
  sessionId?: string
  sidechain?: boolean
  model?: string
  tool?: { id: string; name: string; input: Record<string, unknown> }
}): string {
  return JSON.stringify({
    parentUuid: null,
    isSidechain: options.sidechain ?? false,
    sessionId: options.sessionId ?? 'session-a',
    type: 'assistant',
    message: {
      id: options.id,
      type: 'message',
      role: 'assistant',
      model: options.model ?? 'claude-opus-4-5',
      content: options.tool
        ? [{ type: 'tool_use', ...options.tool }]
        : [{ type: 'text', text: 'Working on it.' }],
      usage: {
        input_tokens: options.usage.input ?? 0,
        cache_read_input_tokens: options.usage.cacheRead ?? 0,
        cache_creation_input_tokens: options.usage.cacheWrite ?? 0,
        output_tokens: options.usage.output ?? 0
      }
    },
    uuid: `${options.id}-${options.minutes}`,
    timestamp: at(options.minutes)
  })
}

export function toolResultLine(options: {
  toolUseId: string
  minutes: number
  content: string
  sessionId?: string
  sidechain?: boolean
}): string {
  return JSON.stringify({
    isSidechain: options.sidechain ?? false,
    sessionId: options.sessionId ?? 'session-a',
    type: 'user',
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: options.toolUseId, content: options.content }]
    },
    timestamp: at(options.minutes)
  })
}

export function userLine(options: { text: string; minutes: number; sessionId?: string }): string {
  return JSON.stringify({
    isSidechain: false,
    sessionId: options.sessionId ?? 'session-a',
    type: 'user',
    message: { role: 'user', content: options.text },
    timestamp: at(options.minutes)
  })
}

export function compactLine(options: { uuid: string; minutes: number }): string {
  return JSON.stringify({
    type: 'system',
    subtype: 'compact_boundary',
    uuid: options.uuid,
    sessionId: 'session-a',
    timestamp: at(options.minutes)
  })
}

/**
 * A short session: a prompt, a job launch, two polls of its log, the same file read three times,
 * a compaction. Message `m2` is streamed as two records whose usage grows.
 */
export function sampleSessionLines(sessionId = 'session-a'): string[] {
  const base = { sessionId }
  return [
    userLine({ ...base, text: '  Train the   baseline and report val loss ', minutes: 0 }),
    assistantLine({
      ...base,
      id: 'm1',
      minutes: 1,
      usage: { input: 10, cacheWrite: 20_000, output: 100 },
      tool: { id: 't1', name: 'Bash', input: { command: 'cd /p && python train.py &' } }
    }),
    toolResultLine({ ...base, toolUseId: 't1', minutes: 1, content: 'started' }),
    assistantLine({
      ...base,
      id: 'm2',
      minutes: 2,
      usage: { input: 5, cacheRead: 20_000, cacheWrite: 500, output: 10 },
      tool: { id: 't2', name: 'Bash', input: { command: 'sleep 300 && tail -n 20 logs/train.log' } }
    }),
    assistantLine({
      ...base,
      id: 'm2',
      minutes: 2,
      usage: { input: 5, cacheRead: 20_000, cacheWrite: 500, output: 60 }
    }),
    toolResultLine({ ...base, toolUseId: 't2', minutes: 8, content: 'epoch 1 loss 0.9' }),
    assistantLine({
      ...base,
      id: 'm3',
      minutes: 8,
      usage: { input: 5, cacheRead: 20_500, cacheWrite: 300, output: 40 },
      tool: { id: 't3', name: 'Read', input: { file_path: '/p/train.py' } }
    }),
    toolResultLine({ ...base, toolUseId: 't3', minutes: 8, content: 'x'.repeat(1000) }),
    assistantLine({
      ...base,
      id: 'm4',
      minutes: 9,
      usage: { input: 5, cacheRead: 21_000, output: 40 },
      tool: { id: 't4', name: 'Read', input: { file_path: '/p/train.py' } }
    }),
    toolResultLine({ ...base, toolUseId: 't4', minutes: 9, content: 'x'.repeat(1000) }),
    assistantLine({
      ...base,
      id: 'm5',
      minutes: 9,
      usage: { input: 5, cacheRead: 22_000, output: 40 },
      tool: { id: 't5', name: 'Read', input: { file_path: '/p/train.py' } }
    }),
    toolResultLine({ ...base, toolUseId: 't5', minutes: 9, content: 'x'.repeat(1000) }),
    assistantLine({
      ...base,
      id: 'm6',
      minutes: 10,
      usage: { input: 5, cacheRead: 23_000, output: 40 },
      tool: { id: 't6', name: 'Bash', input: { command: 'squeue -u me' } }
    }),
    toolResultLine({ ...base, toolUseId: 't6', minutes: 10, content: 'JOBID' }),
    compactLine({ uuid: `${sessionId}-c1`, minutes: 11 }),
    assistantLine({
      ...base,
      id: 'm7',
      minutes: 12,
      usage: { input: 5, cacheWrite: 4000, output: 30 }
    }),
    userLine({ ...base, text: 'thanks', minutes: 13 }),
    assistantLine({
      ...base,
      id: 'm8',
      minutes: 13,
      usage: { input: 5, cacheRead: 4000, output: 20 }
    })
  ]
}
