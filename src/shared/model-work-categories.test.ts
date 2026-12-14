import { describe, expect, it } from 'vitest'
import {
  findCatalogModel,
  findCatalogOption,
  getAgentSessionOptionCatalog
} from './agent-session-option-catalog'
import {
  KNOWN_EFFORT_MODELS,
  MODEL_WORK_CATEGORIES,
  MODEL_WORK_PROVIDERS,
  defaultChain,
  resolveModelRoute,
  supportedEfforts
} from './model-work-categories'

function catalogEfforts(provider: 'claude' | 'codex' | 'gemini', model: string): string[] | null {
  const catalog = getAgentSessionOptionCatalog(provider)
  const entry = catalog ? findCatalogModel(catalog, model) : undefined
  if (!entry) {
    return null
  }
  const option = findCatalogOption(entry, 'effort')
  return option?.kind.type === 'select' ? option.kind.choices.map((choice) => choice.value) : []
}

describe('the default chains use ids from Aster own model catalog', () => {
  it.each(MODEL_WORK_PROVIDERS)('every %s default is a catalog model', (provider) => {
    for (const category of MODEL_WORK_CATEGORIES) {
      for (const { model } of defaultChain(category, provider)) {
        expect(catalogEfforts(provider, model), `${category}: ${model}`).not.toBeNull()
      }
    }
  })

  it('knows the efforts the catalog lists for every model it adjudicates', () => {
    for (const provider of ['claude', 'codex', 'gemini'] as const) {
      const catalog = getAgentSessionOptionCatalog(provider)
      for (const model of catalog?.models ?? []) {
        if (!KNOWN_EFFORT_MODELS.includes(model.id)) {
          continue
        }
        expect(supportedEfforts(model.id), model.id).toEqual(catalogEfforts(provider, model.id))
      }
    }
  })
})

describe('resolving through the shared facade', () => {
  it('answers the first choice and the next entry', () => {
    const first = resolveModelRoute({ category: 'writing', provider: 'claude' })
    const second = resolveModelRoute({ category: 'writing', provider: 'claude', attempt: 1 })
    expect(first).toMatchObject({
      model: 'fable',
      effort: 'high',
      source: 'default',
      fallbackOf: null
    })
    expect(second).toMatchObject({ model: 'opus', fallbackOf: 'fable' })
  })
})
