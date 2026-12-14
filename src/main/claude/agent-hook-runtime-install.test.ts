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
import { AGENT_HOOK_RUNTIME_BUNDLE } from './agent-hook-runtime-bundle.generated'
import { getAgentHookWrapperScript } from './agent-hook-runtime-script'
import {
  agentHookRuntimeAction,
  AGENT_HOOK_EVENT_ENTRIES,
  getAgentHookCommand
} from './agent-hook-runtime-settings'
import { CLAUDE_EVENTS } from './claude-managed-hook-events'
import { ClaudeHookService } from './hook-service'
import { OPENCLAUDE_HOOK_SETTINGS } from './hook-settings'

const CURRENT_CLAUDE = { claudeVersion: '2.1.309 (Claude Code)' }

type Definition = { matcher?: string; hooks?: { command: string; timeout?: number }[] }

let home = ''

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'aster-agent-hook-install-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  mkdirSync(join(home, '.claude'), { recursive: true })
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

function settings(dir = join(home, '.claude')): { hooks: Record<string, Definition[]> } {
  return JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))
}

function runtimeEntries(definitions: Definition[] | undefined): Definition[] {
  return (definitions ?? []).filter((definition) =>
    (definition.hooks ?? []).some((hook) => hook.command.includes('aster-agent-hook.sh'))
  )
}

describe.skipIf(process.platform === 'win32')('agent hook runtime install', () => {
  it('adds one entry per event beside the status hook and poll guard, and writes both files', () => {
    const user: Definition = { matcher: 'Bash', hooks: [{ command: '/usr/local/bin/my-check' }] }
    writeFileSync(
      join(home, '.claude', 'settings.json'),
      JSON.stringify({ hooks: { PreToolUse: [user] } })
    )
    const service = new ClaudeHookService()
    expect(service.install(CURRENT_CLAUDE).state).toBe('installed')
    service.install(CURRENT_CLAUDE)
    const hooks = settings().hooks
    expect(hooks.PreToolUse[0]).toEqual(user)
    for (const entry of AGENT_HOOK_EVENT_ENTRIES) {
      expect(runtimeEntries(hooks[entry.eventName]), entry.eventName).toEqual([
        {
          ...(entry.matcher ? { matcher: entry.matcher } : {}),
          hooks: [getAgentHookCommand(entry.eventName, entry.timeout)]
        }
      ])
    }
    expect(runtimeEntries(hooks.SessionStart)[0].hooks?.[0].timeout).toBe(15)
    // The status hook and the poll guard keep their own entries.
    expect(
      hooks.PreToolUse.some((d) => d.hooks?.[0]?.command.includes('agent-hooks/claude-hook.sh'))
    ).toBe(true)
    expect(
      hooks.PreToolUse.some((d) => d.hooks?.[0]?.command.includes('claude-poll-guard.sh'))
    ).toBe(true)
    const dir = join(home, '.orca', 'agent-hooks')
    expect(readFileSync(join(dir, 'aster-agent-hook.sh'), 'utf8')).toBe(getAgentHookWrapperScript())
    expect(readFileSync(join(dir, 'aster-agent-hook.cjs'), 'utf8')).toBe(AGENT_HOOK_RUNTIME_BUNDLE)
    expect(statSync(join(dir, 'aster-agent-hook.sh')).mode & 0o111).toBeTruthy()
  })

  it('registers PreCompact for the runtime only, never for the status hook', () => {
    new ClaudeHookService().install(CURRENT_CLAUDE)
    const preCompact = settings().hooks.PreCompact
    expect(preCompact).toHaveLength(1)
    expect(preCompact[0].hooks?.[0].command).toContain('aster-agent-hook.sh" PreCompact')
    expect(preCompact[0].hooks?.[0].command).not.toContain('claude-hook.sh')
    expect(CLAUDE_EVENTS.map((event) => event.eventName)).not.toContain('PreCompact')
  })

  it('reaches account profiles through the same install', () => {
    const profile = join(home, 'profiles', 'work')
    mkdirSync(profile, { recursive: true })
    new ClaudeHookService().install({ ...CURRENT_CLAUDE, configDir: profile })
    expect(runtimeEntries(settings(profile).hooks.PreCompact)).toHaveLength(1)
  })

  it('leaves with the managed hooks on remove(), keeping user entries', () => {
    const user: Definition = { hooks: [{ command: 'echo mine' }] }
    writeFileSync(
      join(home, '.claude', 'settings.json'),
      JSON.stringify({ hooks: { PreCompact: [user] } })
    )
    const service = new ClaudeHookService()
    service.install(CURRENT_CLAUDE)
    service.remove()
    const hooks = settings().hooks
    for (const entry of AGENT_HOOK_EVENT_ENTRIES) {
      expect(runtimeEntries(hooks[entry.eventName]), entry.eventName).toEqual([])
    }
    expect(hooks.PreCompact).toEqual([user])
  })

  it('follows the Claude version: install, retire for an older one, leave when unknown', () => {
    expect(
      agentHookRuntimeAction({ agent: 'claude', platform: 'darwin', claudeVersion: '2.1.309' })
    ).toBe('install')
    expect(
      agentHookRuntimeAction({ agent: 'claude', platform: 'darwin', claudeVersion: '2.1.200' })
    ).toBe('retire')
    expect(agentHookRuntimeAction({ agent: 'claude', platform: 'darwin' })).toBe('leave')
    expect(
      agentHookRuntimeAction({ agent: 'claude', platform: 'win32', claudeVersion: '2.1.309' })
    ).toBe('retire')
    expect(
      agentHookRuntimeAction({ agent: 'openclaude', platform: 'darwin', claudeVersion: '2.1.309' })
    ).toBe('leave')
    const service = new ClaudeHookService()
    service.install(CURRENT_CLAUDE)
    service.install({ claudeVersion: '2.1.200' })
    expect(runtimeEntries(settings().hooks.PreCompact)).toEqual([])
    service.install(CURRENT_CLAUDE)
    service.install({})
    expect(runtimeEntries(settings().hooks.PreCompact)).toHaveLength(1)
  })

  it('is Claude-only: Claude-compatible CLIs get no runtime', () => {
    mkdirSync(join(home, '.openclaude'), { recursive: true })
    new ClaudeHookService({
      agent: 'openclaude',
      displayName: 'OpenClaude',
      settings: OPENCLAUDE_HOOK_SETTINGS
    }).install()
    const written = JSON.parse(readFileSync(join(home, '.openclaude', 'settings.json'), 'utf8'))
    expect(runtimeEntries(written.hooks.PreToolUse)).toEqual([])
    expect(existsSync(join(home, '.orca', 'agent-hooks', 'aster-agent-hook.cjs'))).toBe(false)
  })

  it('reaches SSH hosts and WSL guests through the remote install', async () => {
    const { sftp, fs } = createAgentHookMemorySftp()
    const status = await new ClaudeHookService().installRemote(sftp, '/home/dev', CURRENT_CLAUDE)
    expect(status.state).toBe('installed')
    const remote = JSON.parse(fs.files.get('/home/dev/.claude/settings.json') ?? '{}')
    expect(runtimeEntries(remote.hooks.PreCompact)).toHaveLength(1)
    expect(runtimeEntries(remote.hooks.PostToolUse)[0].hooks?.[0].command).toContain(
      '"${HOME-}/.orca/agent-hooks/aster-agent-hook.sh" PostToolUse'
    )
    expect(fs.files.get('/home/dev/.orca/agent-hooks/aster-agent-hook.cjs')).toBe(
      AGENT_HOOK_RUNTIME_BUNDLE
    )
    expect(fs.files.get('/home/dev/.orca/agent-hooks/aster-agent-hook.sh')).toBe(
      getAgentHookWrapperScript()
    )
  })

  it('refreshes installed files after an app update without touching hosts that never had them', async () => {
    const service = new ClaudeHookService()
    await service.refreshManagedScripts()
    expect(existsSync(join(home, '.orca', 'agent-hooks', 'aster-agent-hook.cjs'))).toBe(false)
    service.install(CURRENT_CLAUDE)
    const bundle = join(home, '.orca', 'agent-hooks', 'aster-agent-hook.cjs')
    writeFileSync(bundle, 'stale')
    await service.refreshManagedScripts()
    expect(readFileSync(bundle, 'utf8')).toBe(AGENT_HOOK_RUNTIME_BUNDLE)
  })
})
