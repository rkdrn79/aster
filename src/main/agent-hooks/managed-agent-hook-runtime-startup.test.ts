import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/userData' } }))
// Why: only the hook install is under test; skills are delivered to a real home elsewhere.
vi.mock('../skills/aster-skill-delivery-local', () => ({ deliverLocalAsterSkills: vi.fn() }))

import { AGENT_HOOK_EVENT_ENTRIES } from '../claude/agent-hook-runtime-settings'
import { reconcileStartupManagedAgentHooks } from './managed-agent-hook-startup'

type Definition = { matcher?: string; hooks?: { command: string }[] }

const OTHER_TOOLS_SETTINGS = {
  model: 'opus',
  hooks: {
    SessionStart: [
      {
        matcher: '*',
        hooks: [
          {
            type: 'command',
            command: 'bash -lc "teamai hook-dispatch session-start --tool claude" || true'
          }
        ]
      }
    ],
    PostToolUse: [
      {
        matcher: 'Skill',
        hooks: [
          { type: 'command', command: 'bash -lc "teamai hook-dispatch post-tool-use" || true' }
        ]
      }
    ],
    Stop: [
      {
        hooks: [
          { type: 'command', command: '/home/me/.local/bin/agentcat claude-hook --event Stop' }
        ]
      }
    ]
  }
}

let home = ''

// The Mac's layout: ~/.local/bin/claude -> ~/.local/share/claude/versions/<version>.
function installClaude(versionRun: 'prints the version' | 'fails'): void {
  const versions = join(home, '.local', 'share', 'claude', 'versions')
  mkdirSync(versions, { recursive: true })
  const binary = join(versions, '2.1.309')
  writeFileSync(
    binary,
    versionRun === 'fails' ? '#!/bin/sh\nexit 1\n' : '#!/bin/sh\necho "2.1.309 (Claude Code)"\n'
  )
  chmodSync(binary, 0o755)
  mkdirSync(join(home, '.local', 'bin'), { recursive: true })
  symlinkSync(binary, join(home, '.local', 'bin', 'claude'))
}

function settings(): { model: string; hooks: Record<string, Definition[]> } {
  return JSON.parse(readFileSync(join(home, '.claude', 'settings.json'), 'utf8'))
}

function runtimeEntries(definitions: Definition[] | undefined): Definition[] {
  return (definitions ?? []).filter((definition) =>
    (definition.hooks ?? []).some((hook) => hook.command.includes('aster-agent-hook.sh'))
  )
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'aster-startup-runtime-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  // Why: what a GUI-launched app inherits, without ~/.local/bin.
  vi.stubEnv('PATH', '/usr/bin:/bin:/usr/sbin:/sbin')
  mkdirSync(join(home, '.claude'), { recursive: true })
  writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify(OTHER_TOOLS_SETTINGS))
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

describe.skipIf(process.platform === 'win32')('desktop or orcad start on a Mac-like home', () => {
  it.each([
    ['~/.local/bin is on PATH but --version fails (a slow or scanned first run)', true, 'fails'],
    ['~/.local/bin is not on PATH (a thin service or GUI PATH)', false, 'prints the version'],
    ['both', false, 'fails']
  ] as const)(
    "installs the hook runtime and keeps other tools' hooks when %s",
    async (_name, localBinOnPath, versionRun) => {
      installClaude(versionRun)
      if (localBinOnPath) {
        vi.stubEnv('PATH', `${join(home, '.local', 'bin')}:/usr/bin:/bin`)
      }

      reconcileStartupManagedAgentHooks({
        getSettings: () => ({}),
        isQuitting: () => false,
        shouldHydrateShellPath: false
      })

      await vi.waitFor(() => expect(JSON.stringify(settings())).toContain('aster-agent-hook.sh'))
      const wrapper = join(home, '.orca', 'agent-hooks', 'aster-agent-hook.sh')
      expect(statSync(wrapper).mode & 0o111).toBeTruthy()
      expect(existsSync(join(home, '.orca', 'agent-hooks', 'aster-agent-hook.cjs'))).toBe(true)
      const { hooks, model } = settings()
      for (const entry of AGENT_HOOK_EVENT_ENTRIES) {
        expect(runtimeEntries(hooks[entry.eventName]), entry.eventName).toHaveLength(1)
      }
      expect(model).toBe('opus')
      expect(hooks.SessionStart[0]).toEqual(OTHER_TOOLS_SETTINGS.hooks.SessionStart[0])
      expect(hooks.PostToolUse[0]).toEqual(OTHER_TOOLS_SETTINGS.hooks.PostToolUse[0])
      expect(hooks.Stop[0]).toEqual(OTHER_TOOLS_SETTINGS.hooks.Stop[0])
    }
  )
})
