import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  capturedInput,
  createHookHarness,
  type HookHarness
} from './agent-hook-harness.test-fixture'
import { dispatchAgentHook } from './dispatcher'
import { enabledFamilies, mergeResults, renderOutput } from './hook-output'
import type { AgentHookHandler } from './hook-types'

let harness: HookHarness

beforeEach(() => {
  harness = createHookHarness()
})

afterEach(() => {
  harness.dispose()
})

function handler(
  id: string,
  run: AgentHookHandler['run'],
  family: AgentHookHandler['family'] = 'rules'
): AgentHookHandler {
  return { id, family, events: ['PreToolUse', 'PostToolUse', 'Stop', 'PreCompact'], run }
}

describe('agent hook dispatcher', () => {
  it('merges context, keeps the strictest decision and the first output rewrite', () => {
    const merged = [
      { additionalContext: 'a', updatedToolOutput: { stdout: 'first' } },
      {
        additionalContext: 'b',
        permissionDecision: 'ask' as const,
        permissionDecisionReason: 'ask'
      },
      {
        permissionDecision: 'deny' as const,
        permissionDecisionReason: 'no',
        updatedToolOutput: { stdout: 'second' }
      },
      { permissionDecision: 'ask' as const, permissionDecisionReason: 'later ask' }
    ].reduce(mergeResults, {})
    expect(merged).toEqual({
      additionalContext: 'a\n\nb',
      permissionDecision: 'deny',
      permissionDecisionReason: 'no',
      updatedToolOutput: { stdout: 'first' }
    })
  })

  it('renders each event in the shape Claude 2.1.309 reads', () => {
    expect(
      JSON.parse(
        renderOutput('PreToolUse', {
          permissionDecision: 'deny',
          permissionDecisionReason: 'r',
          additionalContext: 'c'
        })
      )
    ).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: 'r',
        additionalContext: 'c'
      }
    })
    expect(JSON.parse(renderOutput('PostToolUse', { updatedToolOutput: { stdout: 'x' } }))).toEqual(
      {
        hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: { stdout: 'x' } }
      }
    )
    // Stop has no hookSpecificOutput: blocking it is a top-level decision, and only that.
    expect(JSON.parse(renderOutput('Stop', { blockStop: 'register the Run' }))).toEqual({
      decision: 'block',
      reason: 'register the Run'
    })
    expect(renderOutput('Stop', { additionalContext: 'x' })).toBe('{}\n')
    expect(
      JSON.parse(renderOutput('Stop', { blockStop: 'x'.repeat(5000) })).reason.length
    ).toBeLessThanOrEqual(2000)
    expect(mergeResults({ blockStop: 'a' }, { blockStop: 'b' }).blockStop).toBe('a\nb')
    // An output rewrite is PostToolUse-only, a decision PreToolUse-only.
    expect(
      renderOutput('SessionStart', { updatedToolOutput: {}, permissionDecision: 'deny' })
    ).toBe('{}\n')
    // PreCompact stdout is plain text: it becomes summary instructions, so "{}" must never appear.
    expect(renderOutput('PreCompact', {})).toBe('')
    expect(renderOutput('PreCompact', { compactInstructions: 'keep ids' })).toBe('keep ids\n')
    expect(
      renderOutput('PreCompact', { compactInstructions: 'x'.repeat(20_000) }).length
    ).toBeLessThanOrEqual(10_001)
  })

  it('fails open on bad input, outside Aster sessions and for unknown events', async () => {
    const env = harness.env
    expect((await dispatchAgentHook({ stdin: 'not json', env })).stdout).toBe('{}\n')
    expect((await dispatchAgentHook({ eventArg: 'PreCompact', stdin: '', env })).stdout).toBe('')
    const input = JSON.stringify(capturedInput('PreToolUse', 'Bash'))
    const outside = await dispatchAgentHook({ stdin: input, env: { HOME: harness.stateDir } })
    expect(outside).toMatchObject({ stdout: '{}\n', ran: [] })
    const unknown = await dispatchAgentHook({
      stdin: JSON.stringify({ hook_event_name: 'Notification' }),
      env
    })
    expect(unknown.stdout).toBe('{}\n')
  })

  it('acts in a structured chat or an Aster terminal without a pane key', async () => {
    const input = JSON.stringify(capturedInput('PreToolUse', 'Bash'))
    const seen: string[] = []
    const handlers = [handler('probe', () => (seen.push('ran'), undefined))]
    for (const env of [{ ORCA_AGENT_SESSION_ID: 's' }, { ORCA_TERMINAL_HANDLE: 't' }]) {
      await dispatchAgentHook({
        stdin: input,
        env: { ...env, ASTER_AGENT_HOOK_STATE_DIR: harness.stateDir },
        handlers
      })
    }
    expect(seen).toEqual(['ran', 'ran'])
  })

  it('skips a throwing handler and still answers with the others', async () => {
    const handlers = [
      handler('boom', () => {
        throw new Error('boom')
      }),
      handler('ok', () => ({ additionalContext: 'still here' }))
    ]
    const result = await dispatchAgentHook({
      stdin: JSON.stringify(capturedInput('PreToolUse', 'Bash')),
      env: harness.env,
      handlers
    })
    expect(result.failed).toEqual(['boom'])
    expect(JSON.parse(result.stdout).hookSpecificOutput.additionalContext).toBe('still here')
  })

  it('never answers a Stop that Claude is already continuing for', async () => {
    const handlers = [handler('stop', () => ({ additionalContext: 'keep going' }))]
    const stop = capturedInput('Stop', undefined, { stop_hook_active: true })
    const result = await dispatchAgentHook({
      stdin: JSON.stringify(stop),
      env: harness.env,
      handlers
    })
    expect(result).toMatchObject({ stdout: '{}\n', ran: [] })
  })

  it('runs only the families the Token saving switches leave on', async () => {
    expect([...enabledFamilies({})]).toEqual([
      'compaction',
      'trim',
      'reread',
      'loop',
      'hints',
      'rules'
    ])
    expect([...enabledFamilies({ ASTER_AGENT_HOOKS: 'trim, loop,bogus' })]).toEqual([
      'trim',
      'loop'
    ])
    expect(enabledFamilies({ ASTER_AGENT_HOOKS: '' }).size).toBe(0)
    const denyTraining = capturedInput('PreToolUse', 'Bash', {
      tool_input: { command: 'python train.py --lr 3e-4' }
    })
    const on = await harness.output(denyTraining)
    expect(on).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } })
    const off = await harness.run(denyTraining, { ASTER_AGENT_HOOKS: 'trim,reread,loop,hints' })
    expect(off.stdout).toBe('{}\n')
    expect(off.ran).not.toContain('agent-rules')
  })

  it('persists per-session memory in the cache folder between calls', async () => {
    await harness.run(capturedInput('UserPromptSubmit'))
    const pre = capturedInput('PreCompact')
    const result = await harness.run(pre)
    expect(result.stdout).toContain('Do exactly these tool calls in order')
  })
})
