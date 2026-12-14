import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HooksConfig } from '../agent-hooks/installer-utils'
import { applyAgentHookRuntimeHooks } from './agent-hook-runtime-settings'
import { getClaudePollGuardScript } from './poll-guard-script'
import { applyClaudePollGuardHook, hasClaudePollGuardHook } from './poll-guard-settings'

// Claude runs every PreToolUse definition whose matcher fits and merges their answers. The poll
// guard (P1-W: Bash, BashOutput, TaskOutput, Read) and the agent hook runtime (P1-F: `*`) are two
// definitions of their own beside the status hook's; neither install may sweep or shadow the other.
const STATUS_ENTRY = {
  matcher: '*',
  hooks: [{ type: 'command' as const, command: '/bin/sh "$HOME/.orca/agent-hooks/claude-hook.sh"' }]
}

function preToolUse(config: HooksConfig) {
  return (config.hooks?.PreToolUse ?? []).map((definition) => ({
    matcher: definition.matcher,
    script: definition.hooks?.[0]?.command.match(/agent-hooks\/([\w.-]+\.sh)/)?.[1]
  }))
}

const BASE: HooksConfig = { hooks: { PreToolUse: [STATUS_ENTRY] } }

describe('PreToolUse entries of the poll guard and the agent hook runtime', () => {
  it('keeps the status hook, the guard and the runtime as three separate definitions', () => {
    for (const order of ['guard-first', 'runtime-first'] as const) {
      const both =
        order === 'guard-first'
          ? applyAgentHookRuntimeHooks(applyClaudePollGuardHook(BASE, true), true)
          : applyClaudePollGuardHook(applyAgentHookRuntimeHooks(BASE, true), true)
      expect(preToolUse(both)).toHaveLength(3)
      expect(preToolUse(both)).toEqual(
        expect.arrayContaining([
          { matcher: '*', script: 'claude-hook.sh' },
          { matcher: 'Bash|BashOutput|TaskOutput|Read', script: 'claude-poll-guard.sh' },
          { matcher: '*', script: 'aster-agent-hook.sh' }
        ])
      )
    }
  })

  it('removes one without touching the other, and replaces an older guard matcher', () => {
    const both = applyAgentHookRuntimeHooks(applyClaudePollGuardHook(BASE, true), true)
    expect(preToolUse(applyClaudePollGuardHook(both, false)).map((entry) => entry.script)).toEqual([
      'claude-hook.sh',
      'aster-agent-hook.sh'
    ])
    const withoutRuntime = applyAgentHookRuntimeHooks(both, false)
    expect(hasClaudePollGuardHook(withoutRuntime)).toBe(true)
    expect(preToolUse(withoutRuntime).map((entry) => entry.script)).toEqual([
      'claude-hook.sh',
      'claude-poll-guard.sh'
    ])
    // An install made with the old `Bash` matcher is swept and re-added with the widened one.
    const stale: HooksConfig = {
      hooks: {
        PreToolUse: [
          STATUS_ENTRY,
          { matcher: 'Bash', hooks: both.hooks?.PreToolUse?.[1]?.hooks ?? [] }
        ]
      }
    }
    expect(
      preToolUse(applyClaudePollGuardHook(stale, true)).filter(
        (entry) => entry.script === 'claude-poll-guard.sh'
      )
    ).toEqual([{ matcher: 'Bash|BashOutput|TaskOutput|Read', script: 'claude-poll-guard.sh' }])
  })

  describe('the guard script', () => {
    let dir: string
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'aster-poll-guard-coexist-'))
    })
    afterEach(() => rmSync(dir, { recursive: true, force: true }))

    function runGuard(input: string): string {
      const script = join(dir, 'guard.sh')
      writeFileSync(script, getClaudePollGuardScript())
      return execFileSync('/bin/sh', [script], {
        input,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          HOME: dir,
          ORCA_PANE_KEY: 'tab:pane',
          ASTER_POLL_GUARD_STATE: join(dir, 'state.tsv')
        }
      })
    }

    it('fails open on a payload it cannot read, and lets a background wait through', () => {
      expect(runGuard('not json at all sleep tail')).toBe('{}\n')
      expect(runGuard('')).toBe('{}\n')
      const background = JSON.stringify({
        hook_event_name: 'PreToolUse',
        session_id: 's1',
        tool_name: 'Bash',
        tool_input: { command: 'aster research wait --job 42', run_in_background: true }
      })
      expect(runGuard(background)).toBe('{}\n')
    })
  })
})
