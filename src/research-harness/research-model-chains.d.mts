export const MODEL_WORK_CATEGORIES: readonly [
  'orchestrate',
  'experiment-design',
  'writing',
  'figures',
  'analysis',
  'review-claims',
  'review-cross',
  'rebuttal',
  'literature',
  'quick-edit',
  'synthesize'
]
export type ModelWorkCategory = (typeof MODEL_WORK_CATEGORIES)[number]

export const MODEL_WORK_PROVIDERS: readonly ['claude', 'codex', 'gemini']
export type ModelWorkProvider = (typeof MODEL_WORK_PROVIDERS)[number]

export const MODEL_CHAINS_SCHEMA: 'aster_model_chains/v1'
export const MAX_CHAIN_ENTRIES: 8
export const KNOWN_EFFORT_MODELS: readonly string[]

export type ModelChainEntry = { model: string; effort?: string }
export type ModelChainTable = Partial<
  Record<ModelWorkCategory, Partial<Record<ModelWorkProvider, ModelChainEntry[]>>>
>

export type ModelEffortChange = {
  from: string
  to: string | null
  kind: 'floor' | 'ceiling' | 'dropped'
  reason: string
}

export type ModelChainSource = 'project' | 'user' | 'default'

export type ProjectChainsReport = {
  status: 'absent' | 'ok' | 'invalid'
  /** Project-relative path of the file, `/` separators. */
  path: string
  problems: string[]
}

export type ModelRoute = {
  category: ModelWorkCategory
  provider: ModelWorkProvider
  attempt: number
  source: ModelChainSource
  chainLength: number
  chain: string[]
  /** The chain with each entry's own effort, as walked. */
  entries: ModelChainEntry[]
  projectFile: ProjectChainsReport | null
  exhausted: boolean
  model: string | null
  effort: string | null
  effortSource?: 'requested' | 'chain' | 'none'
  effortChange: ModelEffortChange | null
  fallbackOf: string | null
}

export function supportedEfforts(model: string): readonly string[] | null
export function isModelWorkCategory(value: unknown): value is ModelWorkCategory
export function isModelWorkProvider(value: unknown): value is ModelWorkProvider
export function normalizeChain(raw: unknown): { chain: ModelChainEntry[]; problems: string[] }
export function normalizeChainTable(raw: unknown): {
  categories: ModelChainTable
  problems: string[]
}
export function validateChainsDocument(document: unknown): {
  ok: boolean
  categories: ModelChainTable
  problems: string[]
}
export function defaultChain(category: string, provider: string): ModelChainEntry[]
export function chainFor(input: {
  category: ModelWorkCategory
  provider: ModelWorkProvider
  userChains?: ModelChainTable
  projectChains?: ModelChainTable
}): { chain: ModelChainEntry[]; source: ModelChainSource }
export function effortFor(input: {
  model: string
  requested?: string | null
  chainEffort?: string | null
}): {
  effort: string | null
  source: 'requested' | 'chain' | 'none'
  change: ModelEffortChange | null
}
export function resolveModelRoute(input: {
  category: ModelWorkCategory
  provider: ModelWorkProvider
  attempt?: number
  effort?: string | null
  userChains?: ModelChainTable
  projectChains?: ModelChainTable
  projectFile?: ProjectChainsReport | null
}): ModelRoute
export function routeBasis(route: ModelRoute): {
  category: ModelWorkCategory
  provider: ModelWorkProvider
  source: ModelChainSource
  chain: string[]
}
export function pickReviewProvider(
  authorProvider: string | null | undefined,
  available: readonly string[] | null | undefined
): { provider: ModelWorkProvider | null; differsFromAuthor: boolean }
