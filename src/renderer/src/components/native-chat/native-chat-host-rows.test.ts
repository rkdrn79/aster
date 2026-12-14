import { describe, expect, it } from 'vitest'
import type { NativeChatMessage } from '../../../../shared/native-chat-types'
import type { NativeChatResolvedPrompt } from '../../../../shared/native-chat-resolution-receipt'
import type { NativeChatTurnDiff } from './native-chat-turn-diffs'
import {
  mergeNativeChatHostRows,
  NATIVE_CHAT_HOST_ROW_FALLBACK_PX,
  type NativeChatHostRow
} from './native-chat-host-rows'
import {
  buildNativeChatTranscriptSlots,
  nativeChatSlotKey,
  type NativeChatTranscriptSlot
} from './native-chat-transcript-slots'

function message(id: string, timestamp: number | null, role: 'user' | 'assistant' = 'assistant') {
  return {
    id,
    role,
    blocks: [{ type: 'text' as const, text: `text of ${id}` }],
    timestamp,
    source: 'transcript' as const
  } satisfies NativeChatMessage
}

function row(id: string, at: number, extra: Partial<NativeChatHostRow> = {}): NativeChatHostRow {
  return { id, at, node: id, ...extra }
}

function slotsOf(
  messages: NativeChatMessage[],
  hostRows: readonly NativeChatHostRow[] = [],
  olderHistoryUnloaded = false
): NativeChatTranscriptSlot[] {
  return buildNativeChatTranscriptSlots({
    messages,
    turnKeys: messages.map(() => undefined),
    liveTurnKey: undefined,
    receipts: new Map<string, NativeChatResolvedPrompt>(),
    turnStatuses: { active: null, completedByTurn: {} },
    turnDiffs: new Map<string, NativeChatTurnDiff>(),
    expandedTurnKeys: new Set<string>(),
    isWorking: false,
    lifecycleWorking: false,
    hostRows,
    olderHistoryUnloaded
  })
}

/** Row ids in transcript order: a message by its id, a host row as `[id]`. */
function order(slots: readonly NativeChatTranscriptSlot[]): string[] {
  return slots.map((slot) => (slot.kind === 'host' ? `[${slot.id}]` : nativeChatSlotKey(slot)))
}

describe('host rows among the transcript slots', () => {
  const messages = [message('a', 10, 'user'), message('b', 20), message('c', 30, 'user')]

  it('places each row after the last message produced at or before its time', () => {
    const slots = slotsOf(messages, [row('late', 99), row('mid', 25), row('tie', 20)])
    expect(order(slots)).toEqual(['a', 'b', '[tie]', '[mid]', 'c', '[late]'])
  })

  it('opens the transcript with a row older than every message', () => {
    expect(order(slotsOf(messages, [row('early', 1)]))).toEqual(['[early]', 'a', 'b', 'c'])
  })

  it('orders rows with the same time by id, whatever order they were given in', () => {
    const rows = [row('z', 25), row('m', 25), row('a', 25)]
    expect(order(slotsOf(messages, rows))).toEqual(order(slotsOf(messages, rows.toReversed())))
    expect(order(slotsOf(messages, rows))).toEqual(['a', 'b', '[a]', '[m]', '[z]', 'c'])
  })

  it('draws nothing extra for a chat whose host has no rows', () => {
    expect(order(slotsOf(messages))).toEqual(['a', 'b', 'c'])
    expect(mergeNativeChatHostRows([], [])).toEqual([])
  })

  it('treats a message without a time as older than any row', () => {
    const slots = slotsOf([message('a', null, 'user'), message('b', 20)], [row('r', 5)])
    expect(order(slots)).toEqual(['a', '[r]', 'b'])
  })

  it('does not split a run of tool calls, which is one slot', () => {
    const tool = (id: string, timestamp: number): NativeChatMessage => ({
      id,
      role: 'assistant',
      blocks: [{ type: 'tool-call', name: 'shell', input: { command: 'ls' }, state: 'completed' }],
      timestamp,
      source: 'transcript'
    })
    const slots = slotsOf([message('u', 1, 'user'), tool('t1', 2), tool('t2', 4)], [row('r', 3)])
    expect(order(slots)).toEqual(['u', 't1', '[r]'])
    const run = slots.find((slot) => slot.kind === 'message' && slot.message.id === 't1')
    expect(run?.kind === 'message' ? run.workRun?.map((member) => member.id) : null).toEqual([
      't1',
      't2'
    ])
  })

  it('never lands inside the sections that follow a message', () => {
    const base = slotsOf([message('a', 10, 'user'), message('b', 30)])
    const section: NativeChatTranscriptSlot = {
      kind: 'subagent',
      agentId: 'task-1',
      turnKey: undefined,
      entry: undefined,
      expanded: true,
      depth: 1,
      estimatedHeight: 24
    }
    const withSection = [base[0]!, section, base[1]!]
    expect(order(mergeNativeChatHostRows(withSection, [row('r', 15)]))).toEqual([
      'a',
      'subagent-section:task-1',
      '[r]',
      'b'
    ])
  })

  it('leaves out a row from before the loaded history while older history is unloaded', () => {
    const rows = [row('old', 1, { skipBeforeLoaded: true }), row('kept', 1)]
    expect(order(slotsOf(messages, rows, true))).toEqual(['[kept]', 'a', 'b', 'c'])
    expect(order(slotsOf(messages, rows, false))).toEqual(['[kept]', '[old]', 'a', 'b', 'c'])
  })

  it('keeps a slot object for a row object, so a streamed token does not redraw its card', () => {
    const rows = [row('r', 25)]
    const first = slotsOf(messages, rows).find((slot) => slot.kind === 'host')
    const second = slotsOf([...messages, message('d', 40)], rows).find(
      (slot) => slot.kind === 'host'
    )
    expect(first).toBeDefined()
    expect(second).toBe(first)
    expect(first?.estimatedHeight).toBe(NATIVE_CHAT_HOST_ROW_FALLBACK_PX)
  })

  it('keys a host row apart from any message id', () => {
    const [slot] = slotsOf([], [row('a', 1)])
    expect(slot && nativeChatSlotKey(slot)).toBe('host-row:a')
  })
})
