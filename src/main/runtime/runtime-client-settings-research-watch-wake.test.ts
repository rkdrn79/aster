import { describe, expect, it } from 'vitest'
import { createGlobalSettingsFixture } from '../../shared/global-settings-test-fixture'
import type { GlobalSettings } from '../../shared/global-settings-types'
import { SettingsUpdate } from '../../shared/rpc-contract/client-settings-params'
import { normalizeResearchWatchWakeMode } from '../../shared/research/research-watch-wake-mode'
import { RuntimeClientSettingsController } from './runtime-client-settings'

// Why: a desktop pushes "When jobs end" to an Aster server through `settings.update`, and that
// server's watch service reads it back from the store, so the whole path has to hold the value.
describe('RuntimeClientSettingsController "When jobs end"', () => {
  function host() {
    // Why not an old key: a fresh host has no mode saved, as an Aster server never told one.
    const settings: GlobalSettings = createGlobalSettingsFixture({ workspaceDir: '/w' })
    const store = {
      getSettings: () => settings,
      updateSettings: (updates: Partial<GlobalSettings>) => Object.assign(settings, updates)
    }
    return { settings, controller: new RuntimeClientSettingsController(store) }
  }

  it('keeps a pushed mode on the host, beside Token saving', async () => {
    const { settings, controller } = host()
    expect(normalizeResearchWatchWakeMode(settings.researchWatchWakeMode)).toBe('batch')
    const pushed = SettingsUpdate.parse({
      claudeTokenSaving: { subagentModel: 'haiku' },
      researchWatchWakeMode: 'notify'
    })
    await controller.update(pushed)
    expect(settings.researchWatchWakeMode).toBe('notify')
    expect(settings.claudeTokenSaving?.subagentModel).toBe('haiku')
  })

  it('reads an unknown pushed value as the default', async () => {
    const { settings, controller } = host()
    await controller.update(SettingsUpdate.parse({ researchWatchWakeMode: 'whenever' }))
    expect(settings.researchWatchWakeMode).toBe('batch')
  })

  it('leaves the mode alone when an update does not mention it', async () => {
    const { settings, controller } = host()
    await controller.update(SettingsUpdate.parse({ researchWatchWakeMode: 'immediate' }))
    await controller.update(SettingsUpdate.parse({ machineName: 'gpu-1' }))
    expect(settings.researchWatchWakeMode).toBe('immediate')
  })
})
