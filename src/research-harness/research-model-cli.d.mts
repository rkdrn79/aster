import type { ModelRoute } from './research-model-chains.mjs'
import type { ModelRouteLogLine } from './research-model-chains-file.mjs'

export function describeRoute(route: ModelRoute & { basisDigest: string }): string
export function describeRoutes(routes: ModelRouteLogLine[]): string
