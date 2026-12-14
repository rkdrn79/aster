import {
  researchRemoteRunCancelSchema,
  researchRemoteRunLaunchSchema,
  researchRemoteRunRequestSchema,
  type ResearchRemoteRunCancelled,
  type ResearchRemoteRunLaunched,
  type ResearchRemoteRunPlanResult
} from '../../../shared/research/research-remote-run'
import { readHomeRemoteRun } from '../remote-run/research-remote-run-cancel'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import {
  cancelMirrorRun,
  findHomeMirror,
  launchMirrorRun,
  planMirrorRun,
  type ResearchMirrorHomeDeps
} from './research-mirror-home'
import { isOnSameRelay } from './research-mirror-peer-access'
import type { HomeMirror } from './research-mirror-peer-client'

/**
 * The mirror for this project and server, when this server's relay is on and is the one the
 * mirror was registered through. Without it the desktop route (phase 1) is the fallback.
 */
async function relayedMirror(
  deps: ResearchMirrorRouteDeps,
  request: Parameters<typeof findHomeMirror>[1]
): Promise<HomeMirror | null> {
  const mirror = await findHomeMirror(deps.store, request)
  return mirror && isOnSameRelay(mirror.connection.endpoint, deps.relayUrl()) ? mirror : null
}

/** Not a mirror's to answer: the desktop route (phase 1) takes it. */
export const NOT_MIRRORED = Symbol('not-mirrored')

export type ResearchMirrorRouteDeps = ResearchMirrorHomeDeps & {
  /** Runs after a launch was carried out, so results start coming back at once. */
  afterLaunch(work: Promise<void>): void
}

/**
 * On a server's own runtime: a Run to a server this project has a registered mirror for goes
 * through the relay, with no desktop. Anything else is left to the desktop route.
 */
export async function routeThroughMirror(
  deps: ResearchMirrorRouteDeps,
  method: 'researchRemote.plan',
  params: unknown
): Promise<ResearchRemoteRunPlanResult | typeof NOT_MIRRORED>
export async function routeThroughMirror(
  deps: ResearchMirrorRouteDeps,
  method: 'researchRemote.launch',
  params: unknown
): Promise<ResearchRemoteRunLaunched | typeof NOT_MIRRORED>
export async function routeThroughMirror(
  deps: ResearchMirrorRouteDeps,
  method: 'researchRemote.cancel',
  params: unknown
): Promise<ResearchRemoteRunCancelled | typeof NOT_MIRRORED>
export async function routeThroughMirror(
  deps: ResearchMirrorRouteDeps,
  method: 'researchRemote.plan' | 'researchRemote.launch' | 'researchRemote.cancel',
  params: unknown
): Promise<unknown> {
  switch (method) {
    case 'researchRemote.plan': {
      const request = researchRemoteRunRequestSchema.safeParse(params)
      const mirror = request.success ? await relayedMirror(deps, request.data) : null
      return mirror && request.success ? planMirrorRun(deps, mirror, request.data) : NOT_MIRRORED
    }
    case 'researchRemote.launch': {
      const parsed = researchRemoteRunLaunchSchema.safeParse(params)
      if (!parsed.success) {
        return NOT_MIRRORED
      }
      const launch = parsed.data
      const mirror = await relayedMirror(deps, launch)
      if (!mirror) {
        return NOT_MIRRORED
      }
      const { accepted, work } = await launchMirrorRun(deps, mirror, launch)
      deps.afterLaunch(work)
      return accepted
    }
    case 'researchRemote.cancel': {
      const parsed = researchRemoteRunCancelSchema.safeParse(params)
      if (!parsed.success) {
        return NOT_MIRRORED
      }
      const request = parsed.data
      const home = { ops: deps.home, targetId: null, label: 'this server' }
      const { remote, ended } = await readHomeRemoteRun({ home }, request)
      if (remote.route !== 'relay') {
        return NOT_MIRRORED
      }
      const answer = (state: ResearchRemoteRunCancelled['state']): ResearchRemoteRunCancelled => ({
        run: `${request.experiment}/${request.runId}`,
        server: remote.server,
        route: 'relay',
        state,
        how: null
      })
      if (ended || remote.phase === 'ended' || remote.phase === 'failed-to-start') {
        return answer('already-ended')
      }
      const mirror = (await deps.store.list()).find(
        (item): item is HomeMirror => item.id === remote.mirror && item.role === 'home'
      )
      if (!mirror) {
        throw new ResearchRemoteRefusal(
          `The mirror ${request.experiment}/${request.runId} went through was revoked; cancel it on ${remote.server} itself.`
        )
      }
      return cancelMirrorRun(deps, mirror, request)
    }
  }
}
