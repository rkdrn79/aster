import type {
  ModelChainTable,
  ModelRoute,
  ModelWorkCategory,
  ModelWorkProvider,
  ProjectChainsReport
} from './research-model-chains.mjs'

export function modelChainsPath(project: string): string
export function modelRouteLogPath(project: string): string
export function readProjectModelChains(project: string): Promise<{
  chains: ModelChainTable
  report: ProjectChainsReport
}>
export function basisDigest(route: ModelRoute): string
export function resolveProjectModelRoute(
  project: string,
  input: {
    category: ModelWorkCategory
    provider: ModelWorkProvider
    attempt?: number
    effort?: string | null
    userChains?: unknown
  }
): Promise<ModelRoute & { userProblems: string[]; basisDigest: string }>
export type ModelRouteLogLine = {
  at: string
  category: string
  provider: string
  chosen: string | null
  effort: string | null
  attempt: number
  reason: string
  fallbackOf?: string
  session?: string
  detail?: string
  basisDigest?: string
}
export function appendModelRoute(
  project: string,
  record: {
    category: string
    provider: string
    chosen?: string | null
    effort?: string | null
    attempt?: number
    reason?: string
    fallbackOf?: string
    session?: string
    detail?: string
    basisDigest?: string
    at?: string
  }
): Promise<ModelRouteLogLine | null>
export function readModelRoutes(project: string, limit?: number): Promise<ModelRouteLogLine[]>
export function resolveProjectRoot(explicitPath: string | undefined, cwd?: string): Promise<string>
