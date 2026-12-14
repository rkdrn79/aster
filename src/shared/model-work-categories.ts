// Model by work: the vocabulary of kinds of work and the chain logic, for the app. The one
// implementation is `src/research-harness/research-model-chains.mjs`, which the harness CLI ships
// without the rest of the app; this file gives it types and a home under shared/. Nothing here
// reads files; the project file is read by `research-model-chains-file.mjs` on the host.

import type { ModelChainTable } from '../research-harness/research-model-chains.mjs'

export {
  KNOWN_EFFORT_MODELS,
  MAX_CHAIN_ENTRIES,
  MODEL_CHAINS_SCHEMA,
  MODEL_WORK_CATEGORIES,
  MODEL_WORK_PROVIDERS,
  chainFor,
  defaultChain,
  effortFor,
  isModelWorkCategory,
  isModelWorkProvider,
  normalizeChain,
  normalizeChainTable,
  pickReviewProvider,
  resolveModelRoute,
  routeBasis,
  supportedEfforts,
  validateChainsDocument
} from '../research-harness/research-model-chains.mjs'
export type {
  ModelChainEntry,
  ModelChainSource,
  ModelChainTable,
  ModelEffortChange,
  ModelRoute,
  ModelWorkCategory,
  ModelWorkProvider,
  ProjectChainsReport
} from '../research-harness/research-model-chains.mjs'

/** What Settings stores: the person's chains, per kind of work. A missing category uses the defaults;
 *  a project's `.aster/routing/model-chains.json` replaces these per category and provider. */
export type ResearchModelChainSettings = ModelChainTable

/** Composed into GlobalSettings by global-settings-base. */
export type ModelWorkGlobalSettings = { researchModelChains?: ResearchModelChainSettings }
