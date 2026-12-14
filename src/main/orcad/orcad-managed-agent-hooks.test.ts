import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createGlobalSettingsFixture } from '../../shared/global-settings-test-fixture'
import type { GlobalSettings } from '../../shared/global-settings-types'

// Why every installer is mocked: this suite must never write skills into a real home folder.
const deliverLocalAsterSkills = vi.hoisted(() => vi.fn(async () => []))
vi.mock('../skills/aster-skill-delivery-local', () => ({ deliverLocalAsterSkills }))
vi.mock('../codex/codex-hook-reconcile', () => ({ startCodexHooks: vi.fn() }))
vi.mock('../agent-hooks/agent-home-login-shell', () => ({
  adoptLoginShellAgentHomes: vi.fn(() => new Promise<void>(() => {}))
}))
vi.mock('../agent-hooks/local-agent-cli-presence', () => ({
  hydrateAgentCliShellPath: vi.fn(async () => {})
}))
vi.mock('../agent-hooks/managed-agent-hook-startup', () => ({
  reconcileStartupManagedAgentHooks: vi.fn()
}))
vi.mock('../opencode/opencode-status-plugin-startup-refresh', () => ({
  refreshInstalledOpenCodeStatusPlugins: vi.fn()
}))
vi.mock('../../shared/app-environment', () => ({
  getAppEnvironment: () => ({ isPackaged: () => false })
}))

import { startOrcadManagedAgentHooks } from './orcad-managed-agent-hooks'

type Listener = (updates: Partial<GlobalSettings>, settings: GlobalSettings) => void

function startWith(initial: GlobalSettings['optionalAsterSkills']) {
  let settings = createGlobalSettingsFixture({ workspaceDir: '/w', optionalAsterSkills: initial })
  let listener: Listener | undefined
  startOrcadManagedAgentHooks(
    {
      getSettings: () => settings,
      onSettingsChanged: (next: Listener) => {
        listener = next
        return () => {}
      }
    },
    () => {},
    () => {}
  )
  return {
    push(updates: Partial<GlobalSettings>) {
      settings = { ...settings, ...updates }
      listener?.(updates, settings)
    }
  }
}

describe('orcad optional skills follow a pushed switch list', () => {
  beforeEach(() => {
    deliverLocalAsterSkills.mockClear()
  })

  it('re-runs the installer with the new set, and only when the set changed', () => {
    const host = startWith(['aster-jira'])
    host.push({ optionalAsterSkills: ['aster-jira'] })
    expect(deliverLocalAsterSkills).not.toHaveBeenCalled()

    host.push({ optionalAsterSkills: ['aster-linear', 'aster-jira'] })
    expect(deliverLocalAsterSkills).toHaveBeenCalledTimes(1)
    expect(deliverLocalAsterSkills).toHaveBeenLastCalledWith(
      expect.objectContaining({ optionalAsterSkills: ['aster-linear', 'aster-jira'] })
    )
    // The same set again, in another order, is the same set.
    host.push({ optionalAsterSkills: ['aster-jira', 'aster-linear'] })
    expect(deliverLocalAsterSkills).toHaveBeenCalledTimes(1)

    host.push({ optionalAsterSkills: [] })
    expect(deliverLocalAsterSkills).toHaveBeenCalledTimes(2)
  })

  it('leaves the installer alone for updates that do not mention the list', () => {
    const host = startWith(undefined)
    host.push({ machineName: 'gpu-1' })
    expect(deliverLocalAsterSkills).not.toHaveBeenCalled()
    host.push({ optionalAsterSkills: ['aster-emulator'] })
    expect(deliverLocalAsterSkills).toHaveBeenCalledTimes(1)
  })
})
