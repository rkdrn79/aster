import { getDefaultSettings } from '../../shared/constants'
import { buildPtyHostEnv } from './pty/host-env/assembly'
import { registerPtyHandlers } from './pty/register-handlers'
import { createDaemonActiveProviderFixtures } from './pty-ipc-daemon-provider-fixtures'
import { describe, expect, it, vi } from 'vitest'
import { setupPtyIpcSuite } from './pty-ipc-test-harness'
import type { ClaudeTokenSavingSettings } from '../../shared/claude-token-saving'

vi.mock('electron', () => import('./pty-ipc-mock-registry').then((m) => m.electronModuleMock()))
vi.mock('fs', () => import('./pty-ipc-mock-registry').then((m) => m.fsModuleMock()))
vi.mock('node-pty', () => import('./pty-ipc-mock-registry').then((m) => m.nodePtyModuleMock()))
vi.mock('node:child_process', async (importOriginal) =>
  (await import('./pty-ipc-mock-registry')).childProcessModuleMock(await importOriginal())
)
vi.mock('../opencode/hook-service', () =>
  import('./pty-ipc-mock-registry').then((m) => m.openCodeHookServiceModuleMock())
)
vi.mock('../mimo/hook-service', () =>
  import('./pty-ipc-mock-registry').then((m) => m.mimoHookServiceModuleMock())
)
vi.mock('../agent-hooks/server', () =>
  import('./pty-ipc-mock-registry').then((m) => m.agentHookServerModuleMock())
)
vi.mock('../pi/titlebar-extension-service', () =>
  import('./pty-ipc-mock-registry').then((m) => m.piTitlebarExtensionModuleMock())
)
vi.mock('../pwsh', () => import('./pty-ipc-mock-registry').then((m) => m.pwshModuleMock()))
vi.mock('../wsl', async (importOriginal) =>
  (await import('./pty-ipc-mock-registry')).wslModuleMock(await importOriginal())
)
vi.mock('../telemetry/client', () =>
  import('./pty-ipc-mock-registry').then((m) => m.telemetryClientModuleMock())
)
vi.mock('../telemetry/classify-error', () =>
  import('./pty-ipc-mock-registry').then((m) => m.classifyErrorModuleMock())
)
vi.mock('../cli/linux-terminal-orca-cli-shim', () =>
  import('./pty-ipc-mock-registry').then((m) => m.linuxCliShimModuleMock())
)
vi.mock('../memory/pty-registry', () =>
  import('./pty-ipc-mock-registry').then((m) => m.ptyRegistryModuleMock())
)
vi.mock('../agent-hooks/migration-unsupported-pty-state', () =>
  import('./pty-ipc-mock-registry').then((m) => m.migrationUnsupportedPtyModuleMock())
)
vi.mock('../codex/codex-pane-account-registry', () =>
  import('./pty-ipc-mock-registry').then((m) => m.codexPaneAccountRegistryModuleMock())
)
vi.mock('../codex/codex-state-db-backfill-recovery', () =>
  import('./pty-ipc-mock-registry').then((m) => m.codexBackfillRecoveryModuleMock())
)

const TOKEN_ENV_KEYS = [
  'CLAUDE_CODE_AUTO_COMPACT_WINDOW',
  'CLAUDE_CODE_SUBAGENT_MODEL',
  'BASH_MAX_OUTPUT_LENGTH',
  'ASTER_POLL_GUARD'
] as const

const ALL_OFF: ClaudeTokenSavingSettings = {
  autoCompactWindow: 'off',
  subagentModel: 'same',
  commandOutputCap: 'default',
  blockJobPolling: false,
  agentHooks: {
    compaction: false,
    trim: false,
    reread: false,
    loop: false,
    hints: false,
    rules: false
  },
  longChats: 'agent',
  handOffLongChats: false,
  handOffAt: '78'
}

function tokenEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
  return Object.fromEntries(TOKEN_ENV_KEYS.map((key) => [key, env[key]]))
}

describe('Claude token saving in terminal launches', () => {
  const { handlers, mainWindow, spawnAndGetEnv } = setupPtyIpcSuite()
  const settings = (claudeTokenSaving?: ClaudeTokenSavingSettings) => () => ({
    agentStatusHooksEnabled: false,
    ...(claudeTokenSaving ? { claudeTokenSaving } : {})
  })

  it('gives a local Claude terminal launch the default env, over an inherited value', async () => {
    const env = await spawnAndGetEnv(
      undefined,
      { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '900000' },
      undefined,
      settings(),
      'claude',
      'claude'
    )
    expect(tokenEnv(env)).toEqual({
      CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300000',
      CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet',
      BASH_MAX_OUTPUT_LENGTH: '15000',
      ASTER_POLL_GUARD: '1'
    })
  })

  it('keeps the launch env and an inherited value when Aster defers to Claude', async () => {
    const env = await spawnAndGetEnv(
      { CLAUDE_CODE_SUBAGENT_MODEL: 'opus' },
      { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '400000', BASH_MAX_OUTPUT_LENGTH: undefined },
      undefined,
      settings(ALL_OFF),
      'claude',
      'claude'
    )
    expect(tokenEnv(env)).toEqual({
      CLAUDE_CODE_AUTO_COMPACT_WINDOW: '400000',
      CLAUDE_CODE_SUBAGENT_MODEL: 'opus',
      BASH_MAX_OUTPUT_LENGTH: undefined,
      ASTER_POLL_GUARD: '0'
    })
  })

  it.each([undefined, 'codex'] as const)('leaves a %s launch alone', async (launchAgent) => {
    const env = await spawnAndGetEnv(
      undefined,
      { CLAUDE_CODE_AUTO_COMPACT_WINDOW: undefined, ASTER_POLL_GUARD: undefined },
      undefined,
      settings(),
      launchAgent ?? undefined,
      launchAgent
    )
    expect(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW).toBeUndefined()
    expect(env.ASTER_POLL_GUARD).toBeUndefined()
  })

  it('lets the agent Environment setting win over Token saving', () => {
    const env = buildPtyHostEnv(
      'claude-explicit',
      { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '250000' },
      {
        isPackaged: false,
        userDataPath: '/tmp/orca-user-data',
        selectedCodexHomePath: null,
        agentStatusHooksEnabled: false,
        launchAgent: 'claude',
        claudeTokenSaving: {},
        explicitEnv: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '250000' }
      }
    )
    expect(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW).toBe('250000')
    expect(env.CLAUDE_CODE_SUBAGENT_MODEL).toBe('sonnet')
  })

  it('applies the host settings in daemon spawns, as orcad on a server does', async () => {
    const { setupDaemonAdapter } = createDaemonActiveProviderFixtures({ handlers, mainWindow })
    const daemonSpawn = setupDaemonAdapter()
    registerPtyHandlers(mainWindow, undefined, undefined, () => ({
      ...getDefaultSettings('/tmp'),
      agentStatusHooksEnabled: false,
      claudeTokenSaving: { ...ALL_OFF, autoCompactWindow: '500k' }
    }))
    await handlers.get('pty:spawn')!(null, {
      cols: 80,
      rows: 24,
      launchAgent: 'claude',
      command: 'claude'
    })
    expect(tokenEnv(daemonSpawn.mock.calls.at(-1)?.[0].env ?? {})).toEqual({
      CLAUDE_CODE_AUTO_COMPACT_WINDOW: '500000',
      CLAUDE_CODE_SUBAGENT_MODEL: undefined,
      BASH_MAX_OUTPUT_LENGTH: undefined,
      ASTER_POLL_GUARD: '0'
    })
  })
})
