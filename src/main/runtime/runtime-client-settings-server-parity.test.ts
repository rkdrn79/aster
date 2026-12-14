import { describe, expect, it } from 'vitest'
import { createGlobalSettingsFixture } from '../../shared/global-settings-test-fixture'
import type { GlobalSettings } from '../../shared/global-settings-types'
import { SettingsUpdate } from '../../shared/rpc-contract/client-settings-params'
import { RuntimeClientSettingsController } from './runtime-client-settings'

// Why: a desktop pushes "Model by work" chains and the optional skills through `settings.update`,
// and `aster research model resolve` on the server reads them back from its store.
describe('RuntimeClientSettingsController server parity settings', () => {
  function host() {
    const settings = createGlobalSettingsFixture({ workspaceDir: '/w' })
    const changed: Partial<GlobalSettings>[] = []
    const store = {
      getSettings: () => settings,
      updateSettings: (updates: Partial<GlobalSettings>) => {
        changed.push(updates)
        Object.assign(settings, updates)
      }
    }
    return { settings, changed, controller: new RuntimeClientSettingsController(store) }
  }

  it('keeps pushed chains where researchModel.userChains reads them', async () => {
    const { settings, controller } = host()
    const pushed = SettingsUpdate.parse({
      researchModelChains: {
        writing: { claude: [{ model: 'claude-sonnet-5-5', effort: 'high' }, 'claude-haiku-4-5'] },
        bogus: { claude: [{ model: 'x' }] }
      }
    })
    await controller.update(pushed)
    expect(settings.researchModelChains).toEqual({
      writing: {
        claude: [{ model: 'claude-sonnet-5-5', effort: 'high' }, { model: 'claude-haiku-4-5' }]
      }
    })
    // An empty table clears what an earlier push set.
    await controller.update(SettingsUpdate.parse({ researchModelChains: {} }))
    expect(settings.researchModelChains).toEqual({})
  })

  it('keeps the pushed optional skills as known names in catalog order', async () => {
    const { settings, changed, controller } = host()
    await controller.update(
      SettingsUpdate.parse({ optionalAsterSkills: ['aster-linear', 'aster-nope', 'aster-jira'] })
    )
    expect(settings.optionalAsterSkills).toEqual(['aster-jira', 'aster-linear'])
    expect(changed.at(-1)).toHaveProperty('optionalAsterSkills')
  })

  it('still refuses a key it does not know', () => {
    expect(SettingsUpdate.safeParse({ researchModelChain: {} }).success).toBe(false)
  })
})
