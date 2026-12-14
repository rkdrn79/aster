// Model by work (plan 4.6-3): which model does a piece of work get, and what comes next when the
// provider refuses it. Ported as an idea from oh-my-hermes (MIT) `src/coding/model_routing.py`:
// routing names the kind of thinking, never a vendor, and a chain lists next candidates. Unlike
// OMH, Aster itself walks the chain (see src/main/runtime/structured-model-fallback.ts).
//
// Pure on purpose: no node:* imports, no clock, no files. The renderer, the main process, orcad and
// the harness CLI all import this one file; `src/shared/model-work-categories.ts` re-exports it.
// Reading `.aster/routing/model-chains.json` lives in research-model-chains-file.mjs.

export const MODEL_WORK_CATEGORIES = Object.freeze([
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
])

export const MODEL_WORK_PROVIDERS = Object.freeze(['claude', 'codex', 'gemini'])

export const MODEL_CHAINS_SCHEMA = 'aster_model_chains/v1'

/** A chain longer than this is cut: it is advice about what to try next, not a model list. */
export const MAX_CHAIN_ENTRIES = 8

// ---------------------------------------------------------------------------------------------
// The default table. Update it here, once a month. Every id must be one of Aster's own catalog
// ids (src/shared/agent-session-option-catalog-*.ts); a unit test checks that.
// ---------------------------------------------------------------------------------------------

/** Strongest first. `strong` is for writing and review, `fast` for quick edits and summaries. */
const TIERS = Object.freeze({
  strong: {
    claude: ['fable', 'opus'],
    codex: ['gpt-5.6-sol', 'gpt-5.6-terra'],
    gemini: ['gemini-3-pro-preview', 'gemini-2.5-pro']
  },
  balanced: {
    claude: ['opus', 'sonnet'],
    codex: ['gpt-5.6-terra', 'gpt-5.6-sol'],
    gemini: ['gemini-3-pro-preview', 'gemini-3-flash-preview']
  },
  fast: {
    claude: ['haiku', 'sonnet'],
    codex: ['gpt-5.6-luna', 'gpt-5.6-terra'],
    gemini: ['gemini-3-flash-preview', 'gemini-2.5-flash']
  }
})

/** Category -> [tier, effort]. The effort is dropped for a model that has no effort control. */
const CATEGORY_DEFAULTS = Object.freeze({
  orchestrate: ['balanced', 'high'],
  'experiment-design': ['strong', 'high'],
  writing: ['strong', 'high'],
  figures: ['strong', 'medium'],
  analysis: ['balanced', 'medium'],
  'review-claims': ['strong', 'high'],
  'review-cross': ['strong', 'high'],
  rebuttal: ['strong', 'high'],
  literature: ['balanced', 'medium'],
  'quick-edit': ['fast', 'low'],
  synthesize: ['fast', 'low']
})

// ---------------------------------------------------------------------------------------------
// Effort ladders. What each model accepts for `--effort`, copied from the catalogs; a unit test
// compares them. A model not listed here is not adjudicated: its effort passes through.
// ---------------------------------------------------------------------------------------------

const CLAUDE_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max'])
const CODEX_EFFORTS = Object.freeze(['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'])
const EFFORT_LADDER = CODEX_EFFORTS

/** Exact catalog ids first, then families for pinned ids such as `claude-opus-5-5`. */
const EXACT_EFFORTS = Object.freeze({
  fable: CLAUDE_EFFORTS,
  opus: CLAUDE_EFFORTS,
  sonnet: CLAUDE_EFFORTS,
  haiku: [],
  'gpt-5.6-sol': CODEX_EFFORTS,
  'gpt-5.6-terra': CODEX_EFFORTS,
  'gpt-5.6-luna': CODEX_EFFORTS.slice(0, CODEX_EFFORTS.indexOf('max') + 1),
  'gpt-5.5': CODEX_EFFORTS.slice(0, CODEX_EFFORTS.indexOf('xhigh') + 1),
  'gpt-5.2-codex': CODEX_EFFORTS.slice(0, CODEX_EFFORTS.indexOf('xhigh') + 1),
  'gemini-3-pro-preview': [],
  'gemini-3-flash-preview': [],
  'gemini-2.5-pro': [],
  'gemini-2.5-flash': []
})

/** The efforts a model accepts, in ladder order; [] for a model with no effort control, null when unknown. */
export function supportedEfforts(model) {
  const id = String(model ?? '')
    .trim()
    .toLowerCase()
    .replace(/\[[^\]]*\]$/u, '')
  if (Object.hasOwn(EXACT_EFFORTS, id)) {
    return EXACT_EFFORTS[id]
  }
  if (id.startsWith('claude-haiku')) {
    return []
  }
  if (/^claude-(?:opus|fable|sonnet|mythos)/u.test(id)) {
    return CLAUDE_EFFORTS
  }
  return null
}

/** Exposed for the catalog-parity test. */
export const KNOWN_EFFORT_MODELS = Object.freeze(Object.keys(EXACT_EFFORTS))

// ---------------------------------------------------------------------------------------------

const MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/[\]-]{0,63}$/u
const EFFORT_PATTERN = /^[a-z]{2,12}$/u

export function isModelWorkCategory(value) {
  return typeof value === 'string' && MODEL_WORK_CATEGORIES.includes(value)
}

export function isModelWorkProvider(value) {
  return typeof value === 'string' && MODEL_WORK_PROVIDERS.includes(value)
}

function recordOf(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null
}

/**
 * One chain as written by a person or a file. Entries that are not `{model, effort?}` with a
 * usable id are dropped and named in `problems`; the rest is deduped by model (first wins) and cut
 * at MAX_CHAIN_ENTRIES.
 */
export function normalizeChain(raw) {
  const problems = []
  if (!Array.isArray(raw)) {
    return { chain: [], problems: ['a chain must be a list'] }
  }
  const chain = []
  const seen = new Set()
  raw.forEach((entry, index) => {
    const item = typeof entry === 'string' ? { model: entry } : recordOf(entry)
    const model = typeof item?.model === 'string' ? item.model.trim() : ''
    if (!model || !MODEL_ID_PATTERN.test(model)) {
      problems.push(`entry ${String(index + 1)} has no usable model id`)
      return
    }
    const effort =
      typeof item.effort === 'string' && item.effort.trim() ? item.effort.trim().toLowerCase() : ''
    if (item.effort !== undefined && item.effort !== '' && !EFFORT_PATTERN.test(effort)) {
      problems.push(`entry ${String(index + 1)} (${model}) has an unusable effort`)
      return
    }
    if (seen.has(model)) {
      return
    }
    seen.add(model)
    chain.push(effort ? { model, effort } : { model })
  })
  if (chain.length > MAX_CHAIN_ENTRIES) {
    chain.length = MAX_CHAIN_ENTRIES
  }
  return { chain, problems }
}

/**
 * `{ [category]: { [provider]: [{model, effort?}] } }`, from user settings (lenient: whatever is
 * wrong is dropped) or a project file (strict: see validateChainsDocument).
 */
export function normalizeChainTable(raw) {
  const problems = []
  const categories = {}
  const table = recordOf(raw)
  if (!table) {
    return { categories, problems: raw === undefined ? [] : ['categories must be an object'] }
  }
  for (const [category, byProvider] of Object.entries(table)) {
    if (!isModelWorkCategory(category)) {
      problems.push(`unknown category "${category}"`)
      continue
    }
    const providers = recordOf(byProvider)
    if (!providers) {
      problems.push(`${category}: expected an object with claude, codex or gemini chains`)
      continue
    }
    for (const [provider, rawChain] of Object.entries(providers)) {
      if (!isModelWorkProvider(provider)) {
        problems.push(`${category}: unknown provider "${provider}"`)
        continue
      }
      const { chain, problems: chainProblems } = normalizeChain(rawChain)
      problems.push(...chainProblems.map((problem) => `${category}.${provider}: ${problem}`))
      if (chain.length > 0) {
        categories[category] = { ...categories[category], [provider]: chain }
      }
    }
  }
  return { categories, problems }
}

/**
 * A project file, all or nothing: anything wrong makes the whole file unusable, so a typo never
 * silently routes work to a model nobody chose. Returns `{ ok, categories, problems }`.
 */
export function validateChainsDocument(document) {
  const root = recordOf(document)
  if (!root) {
    return { ok: false, categories: {}, problems: ['the file must hold a JSON object'] }
  }
  const problems = []
  if (root.schema !== MODEL_CHAINS_SCHEMA) {
    problems.push(`schema must be "${MODEL_CHAINS_SCHEMA}"`)
  }
  const strict = normalizeChainTable(root.categories ?? {})
  problems.push(...strict.problems)
  if (root.categories !== undefined && !recordOf(root.categories)) {
    problems.push('categories must be an object')
  }
  return problems.length > 0
    ? { ok: false, categories: {}, problems }
    : { ok: true, categories: strict.categories, problems: [] }
}

/** The built-in chain for one category and provider. Efforts only where the model has an effort control. */
export function defaultChain(category, provider) {
  const defaults = CATEGORY_DEFAULTS[category]
  if (!defaults || !isModelWorkProvider(provider)) {
    return []
  }
  const [tier, effort] = defaults
  return TIERS[tier][provider].map((model) => {
    const ladder = supportedEfforts(model)
    return ladder && ladder.length === 0 ? { model } : { model, effort }
  })
}

/**
 * Which chain applies and where it came from. A project entry replaces the user's for that
 * category and provider; the user's replaces the default.
 */
export function chainFor({ category, provider, userChains, projectChains }) {
  const fromProject = projectChains?.[category]?.[provider]
  if (fromProject?.length) {
    return { chain: fromProject.slice(0, MAX_CHAIN_ENTRIES), source: 'project' }
  }
  const fromUser = userChains?.[category]?.[provider]
  if (fromUser?.length) {
    return { chain: fromUser.slice(0, MAX_CHAIN_ENTRIES), source: 'user' }
  }
  return { chain: defaultChain(category, provider), source: 'default' }
}

/**
 * The effort a model will actually get. `requested` wins over the chain entry's effort, which wins
 * over none. An effort the model does not take is moved to its nearest rung (a floor when the ask is
 * below the ladder, a ceiling when above) or dropped when the model has no effort control; the
 * change is returned so the caller records that it happened.
 */
export function effortFor({ model, requested, chainEffort }) {
  const source = requested ? 'requested' : chainEffort ? 'chain' : 'none'
  const wanted = (requested || chainEffort || '').trim().toLowerCase()
  if (!wanted) {
    return { effort: null, source, change: null }
  }
  const ladder = supportedEfforts(model)
  if (ladder === null) {
    return { effort: wanted, source, change: null }
  }
  if (ladder.length === 0) {
    return {
      effort: null,
      source,
      change: {
        from: wanted,
        to: null,
        kind: 'dropped',
        reason: `${model} takes no effort setting`
      }
    }
  }
  if (ladder.includes(wanted)) {
    return { effort: wanted, source, change: null }
  }
  const asked = EFFORT_LADDER.indexOf(wanted)
  if (asked === -1) {
    const to = ladder[0]
    return {
      effort: to,
      source,
      change: {
        from: wanted,
        to,
        kind: 'floor',
        reason: `${wanted} is not an effort ${model} takes`
      }
    }
  }
  const floor = ladder[0]
  const ceiling = ladder.at(-1)
  if (asked < EFFORT_LADDER.indexOf(floor)) {
    return {
      effort: floor,
      source,
      change: { from: wanted, to: floor, kind: 'floor', reason: `${model} starts at ${floor}` }
    }
  }
  return {
    effort: ceiling,
    source,
    change: { from: wanted, to: ceiling, kind: 'ceiling', reason: `${model} stops at ${ceiling}` }
  }
}

/**
 * The one answer. `attempt` is 0 for the first choice and counts up as the provider refuses.
 * `projectFile` is what reading the project file reported, carried through so a caller can show
 * that an invalid file was ignored. A chain that runs out answers `{ exhausted: true, model: null }`.
 */
export function resolveModelRoute(input) {
  const category = input.category
  const provider = input.provider
  const attempt = Number.isInteger(input.attempt) && input.attempt > 0 ? input.attempt : 0
  const { chain, source } = chainFor({
    category,
    provider,
    userChains: input.userChains,
    projectChains: input.projectChains
  })
  const base = {
    category,
    provider,
    attempt,
    source,
    chainLength: chain.length,
    chain: chain.map((entry) => entry.model),
    entries: chain,
    projectFile: input.projectFile ?? null
  }
  const entry = chain[attempt]
  if (!entry) {
    return {
      ...base,
      exhausted: true,
      model: null,
      effort: null,
      fallbackOf: chain.at(-1)?.model ?? null,
      effortChange: null
    }
  }
  const effort = effortFor({
    model: entry.model,
    requested: input.effort,
    chainEffort: entry.effort
  })
  return {
    ...base,
    exhausted: false,
    model: entry.model,
    effort: effort.effort,
    effortSource: effort.source,
    effortChange: effort.change,
    fallbackOf: attempt > 0 ? chain[attempt - 1].model : null
  }
}

/** What goes into the digest: the chain actually used, not the files it came from. */
export function routeBasis(route) {
  return {
    category: route.category,
    provider: route.provider,
    source: route.source,
    chain: route.chain
  }
}

/**
 * A reviewer should not be the author's own provider when another one is set up and signed in.
 * `available` is the providers that are both; the author's provider is used only when it is the
 * sole one left.
 */
export function pickReviewProvider(authorProvider, available) {
  const usable = (available ?? []).filter(isModelWorkProvider)
  const other = usable.find((provider) => provider !== authorProvider)
  if (other) {
    return { provider: other, differsFromAuthor: true }
  }
  if (usable.includes(authorProvider)) {
    return { provider: authorProvider, differsFromAuthor: false }
  }
  return { provider: usable[0] ?? null, differsFromAuthor: usable.length > 0 }
}
