export const UNKNOWN_DEPENDENCY: 'unknown_dependency'
export const SELF_DEPENDENCY: 'self_dependency'
export const BOTTLENECK_LIMIT: 3

/** Per node, the ids it depends on: a Map or a plain object. */
export type GraphParents =
  | ReadonlyMap<string, Iterable<string>>
  | Readonly<Record<string, Iterable<string>>>

export function edgeProblem(
  node: string,
  parents: Iterable<string>,
  known: ReadonlySet<string> | readonly string[]
): ['unknown_dependency' | 'self_dependency', string] | null

export function layerOf(
  ids: readonly string[],
  parents: GraphParents,
  options?: { strict?: boolean }
): [Map<string, number>, string[]]

export function layers(ids: readonly string[], parents: GraphParents): string[][] | null

export function ready(
  candidates: Iterable<string>,
  parents: GraphParents,
  satisfied: ReadonlySet<string> | readonly string[]
): string[]

export function criticalPath(ids: readonly string[], parents: GraphParents): string[]

export function bottlenecks(
  ids: readonly string[],
  parents: GraphParents,
  options?: { limit?: number }
): [string, number][]

export type ScopePath = [under: string[], glob: string, file: string]

export function scopePath(entry: string): ScopePath

export function scopesMeet(first: ScopePath, second: ScopePath): boolean

export function sharedScopePairs(
  scopes: readonly [string, Iterable<string>][],
  parents: GraphParents,
  options?: { asPaths?: boolean }
): [string, string, string[], boolean][]

export function pathInScope(path: string, scope: Iterable<string>): boolean
