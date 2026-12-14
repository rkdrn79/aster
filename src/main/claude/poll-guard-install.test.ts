import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/userData' } }))

import { createAgentHookMemorySftp } from '../agent-hooks/agent-hook-memory-sftp.test-fixture'
import { ClaudeHookService } from './hook-service'
import { OPENCLAUDE_HOOK_SETTINGS } from './hook-settings'
import { getClaudePollGuardScript } from './poll-guard-script'
import { getClaudePollGuardHook } from './poll-guard-settings'

const GUARD_MATCHER = 'Bash|BashOutput|TaskOutput|Read'

const CURRENT_CLAUDE = { claudeVersion: '2.1.261 (Claude Code)' }

type Definition = { matcher?: string; hooks?: { command: string }[] }

let home = ''

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'aster-poll-guard-install-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  mkdirSync(join(home, '.claude'), { recursive: true })
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

function settings(): { hooks: Record<string, Definition[]> } {
  return JSON.parse(readFileSync(join(home, '.claude', 'settings.json'), 'utf8'))
}

function guardEntries(definitions: Definition[] | undefined): Definition[] {
  return (definitions ?? []).filter((definition) =>
    (definition.hooks ?? []).some((hook) => hook.command.includes('claude-poll-guard.sh'))
  )
}

describe.skipIf(process.platform === 'win32')('poll guard install', () => {
  it('adds its own PreToolUse entry and script beside the status hook, once', () => {
    const user: Definition = { matcher: 'Bash', hooks: [{ command: '/usr/local/bin/my-check' }] }
    writeFileSync(
      join(home, '.claude', 'settings.json'),
      JSON.stringify({ hooks: { PreToolUse: [user] } })
    )
    const service = new ClaudeHookService()
    expect(service.install(CURRENT_CLAUDE).state).toBe('installed')
    service.install(CURRENT_CLAUDE)
    const preToolUse = settings().hooks.PreToolUse
    expect(preToolUse[0]).toEqual(user)
    expect(guardEntries(preToolUse)).toEqual([
      { matcher: GUARD_MATCHER, hooks: [getClaudePollGuardHook()] }
    ])
    // The status hook keeps its own catch-all entry.
    expect(
      preToolUse.some(
        (definition) =>
          definition.matcher === '*' &&
          definition.hooks?.[0]?.command.includes('agent-hooks/claude-hook.sh')
      )
    ).toBe(true)
    const script = join(home, '.orca', 'agent-hooks', 'claude-poll-guard.sh')
    expect(readFileSync(script, 'utf8')).toBe(getClaudePollGuardScript())
    expect(statSync(script).mode & 0o111).toBeTruthy()
  })

  it('sees Bash, BashOutput, TaskOutput and Read, so a background task read is counted', () => {
    new ClaudeHookService().install(CURRENT_CLAUDE)
    const [entry] = guardEntries(settings().hooks.PreToolUse)
    const names = entry.matcher?.split('|') ?? []
    expect(names).toEqual(['Bash', 'BashOutput', 'TaskOutput', 'Read'])
    for (const tool of ['Bash', 'BashOutput', 'TaskOutput', 'Read']) {
      expect(new RegExp(`^(?:${entry.matcher})$`).test(tool)).toBe(true)
    }
    expect(new RegExp(`^(?:${entry.matcher})$`).test('Edit')).toBe(false)
  })

  it('replaces the Bash-only entry an older Aster wrote, leaving one guard entry', () => {
    const user: Definition = { matcher: 'Bash', hooks: [{ command: '/usr/local/bin/my-check' }] }
    const older: Definition = { matcher: 'Bash', hooks: [getClaudePollGuardHook()] }
    writeFileSync(
      join(home, '.claude', 'settings.json'),
      JSON.stringify({ hooks: { PreToolUse: [user, older] } })
    )
    new ClaudeHookService().install(CURRENT_CLAUDE)
    const preToolUse = settings().hooks.PreToolUse
    expect(preToolUse[0]).toEqual(user)
    expect(guardEntries(preToolUse)).toEqual([
      { matcher: GUARD_MATCHER, hooks: [getClaudePollGuardHook()] }
    ])
  })

  it('leaves with the managed hooks on remove(), keeping user entries', () => {
    const service = new ClaudeHookService()
    service.install(CURRENT_CLAUDE)
    service.remove()
    expect(guardEntries(settings().hooks.PreToolUse)).toEqual([])
    expect(settings().hooks.PreToolUse).toBeUndefined()
  })

  it('is Claude-only: Claude-compatible CLIs keep their own settings unguarded', () => {
    mkdirSync(join(home, '.openclaude'), { recursive: true })
    const service = new ClaudeHookService({
      agent: 'openclaude',
      displayName: 'OpenClaude',
      settings: OPENCLAUDE_HOOK_SETTINGS
    })
    service.install()
    const written = JSON.parse(readFileSync(join(home, '.openclaude', 'settings.json'), 'utf8'))
    expect(guardEntries(written.hooks.PreToolUse)).toEqual([])
    expect(existsSync(join(home, '.orca', 'agent-hooks', 'claude-poll-guard.sh'))).toBe(false)
  })

  it('reaches SSH hosts and WSL guests through the remote install', async () => {
    const { sftp, fs } = createAgentHookMemorySftp()
    const { files } = fs
    const status = await new ClaudeHookService().installRemote(sftp, '/home/dev', CURRENT_CLAUDE)
    expect(status.state).toBe('installed')
    const remote = JSON.parse(files.get('/home/dev/.claude/settings.json') ?? '{}')
    expect(guardEntries(remote.hooks.PreToolUse)).toHaveLength(1)
    expect(guardEntries(remote.hooks.PreToolUse)[0].hooks?.[0].command).toContain(
      '"${HOME-}/.orca/agent-hooks/claude-poll-guard.sh"'
    )
    expect(files.get('/home/dev/.orca/agent-hooks/claude-poll-guard.sh')).toBe(
      getClaudePollGuardScript()
    )
  })
})
