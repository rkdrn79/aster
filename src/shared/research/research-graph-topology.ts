// The research graph's topology (layers, critical path, bottlenecks, shared write scopes), ported
// from oh-my-hermes `dag_core.py` (MIT) into the harness. One file serves the harness CLI, the main
// process, orcad and the renderer, so this facade only re-exports it with types.
export {
  BOTTLENECK_LIMIT,
  SELF_DEPENDENCY,
  UNKNOWN_DEPENDENCY,
  bottlenecks,
  criticalPath,
  edgeProblem,
  layerOf,
  layers,
  pathInScope,
  ready,
  scopePath,
  scopesMeet,
  sharedScopePairs,
  type GraphParents,
  type ScopePath
} from '../../research-harness/research-graph-dag-core.mjs'
