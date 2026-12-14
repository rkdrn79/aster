import {
  MAX_CHAIN_ENTRIES,
  defaultChain,
  normalizeChain,
  supportedEfforts,
  type ModelChainEntry,
  type ModelChainTable,
  type ModelWorkCategory,
  type ModelWorkProvider
} from '../../../../shared/model-work-categories'

/** The providers Settings edits. Gemini chains are read from the project file and the CLI only. */
export const MODEL_BY_WORK_PROVIDERS = [
  'claude',
  'codex'
] as const satisfies readonly ModelWorkProvider[]

export type ChainEdit =
  | { kind: 'add'; model: string }
  | { kind: 'remove'; index: number }
  | { kind: 'move'; index: number; by: -1 | 1 }
  | { kind: 'model'; index: number; model: string }
  | { kind: 'effort'; index: number; effort: string | null }
  | { kind: 'reset' }

/** The chain a row shows and runs: the person's, else Aster's default. */
export function effectiveChain(
  settings: ModelChainTable | undefined,
  category: ModelWorkCategory,
  provider: ModelWorkProvider
): { chain: ModelChainEntry[]; custom: boolean } {
  const saved = settings?.[category]?.[provider]
  return saved?.length
    ? { chain: saved, custom: true }
    : { chain: defaultChain(category, provider), custom: false }
}

const sameChain = (a: readonly ModelChainEntry[], b: readonly ModelChainEntry[]): boolean =>
  a.length === b.length &&
  a.every((entry, index) => entry.model === b[index].model && entry.effort === b[index].effort)

function withChain(
  settings: ModelChainTable | undefined,
  category: ModelWorkCategory,
  provider: ModelWorkProvider,
  chain: ModelChainEntry[]
): ModelChainTable {
  const { [category]: current, ...others } = settings ?? {}
  const { [provider]: _replaced, ...rest } = current ?? {}
  // A chain equal to the default is not stored: the row is then "default", and follows Aster's updates.
  const keep = chain.length > 0 && !sameChain(chain, defaultChain(category, provider))
  const next = keep ? { ...rest, [provider]: chain } : rest
  return Object.keys(next).length > 0 ? { ...others, [category]: next } : others
}

/** The settings after one edit of one row's chain for one provider. */
export function applyChainEdit(
  settings: ModelChainTable | undefined,
  category: ModelWorkCategory,
  provider: ModelWorkProvider,
  edit: ChainEdit
): ModelChainTable {
  if (edit.kind === 'reset') {
    return withChain(settings, category, provider, [])
  }
  const chain = effectiveChain(settings, category, provider).chain.map((entry) => ({ ...entry }))
  switch (edit.kind) {
    case 'add':
      chain.push({ model: edit.model })
      break
    case 'remove':
      chain.splice(edit.index, 1)
      break
    case 'move': {
      const to = edit.index + edit.by
      if (to < 0 || to >= chain.length) {
        return settings ?? {}
      }
      ;[chain[edit.index], chain[to]] = [chain[to], chain[edit.index]]
      break
    }
    case 'model': {
      const entry = chain[edit.index]
      if (!entry) {
        return settings ?? {}
      }
      entry.model = edit.model
      // An effort the new model does not take goes with the old one.
      const efforts = supportedEfforts(edit.model)
      if (entry.effort && efforts && !efforts.includes(entry.effort)) {
        delete entry.effort
      }
      break
    }
    case 'effort': {
      const entry = chain[edit.index]
      if (!entry) {
        return settings ?? {}
      }
      if (edit.effort) {
        entry.effort = edit.effort
      } else {
        delete entry.effort
      }
      break
    }
  }
  // Dedupe by model and the 8-entry cap are the chain's own rules.
  const normalized = normalizeChain(chain).chain.slice(0, MAX_CHAIN_ENTRIES)
  return withChain(settings, category, provider, normalized)
}

/** Whether a row holds anything of the person's, for "Use defaults". */
export function rowIsCustom(
  settings: ModelChainTable | undefined,
  category: ModelWorkCategory
): boolean {
  return MODEL_BY_WORK_PROVIDERS.some(
    (provider) => effectiveChain(settings, category, provider).custom
  )
}

/** A row reset to Aster's defaults for every provider. */
export function resetRow(
  settings: ModelChainTable | undefined,
  category: ModelWorkCategory
): ModelChainTable {
  const { [category]: _removed, ...others } = settings ?? {}
  return others
}

/** One line for a chain, models in order, effort after the first: `fable (high) › opus`. */
export function chainSummary(chain: readonly ModelChainEntry[]): string {
  return chain
    .map((entry, index) =>
      index === 0 && entry.effort ? `${entry.model} (${entry.effort})` : entry.model
    )
    .join(' › ')
}
