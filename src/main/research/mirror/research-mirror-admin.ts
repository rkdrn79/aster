import { mkdir, realpath } from 'node:fs/promises'
import {
  researchMirrorAdmitParamsSchema,
  researchMirrorAdoptParamsSchema,
  researchMirrorListing,
  researchMirrorRevokeParamsSchema,
  type ResearchMirrorAdmitResult,
  type ResearchMirrorList,
  type ResearchMirrorListing,
  type ResearchMirrorRecord,
  type ResearchMirrorRevokeResult
} from '../../../shared/research/research-mirror'
import type { RpcCallerIdentity } from '../../runtime/rpc/rpc-caller-identity'
import { ResearchRemoteRefusal } from '../remote-run/research-remote-run-deps'
import { isOnSameRelay, type ResearchMirrorPeerAccess } from './research-mirror-peer-access'
import type { ResearchMirrorStore } from './research-mirror-store'

/**
 * Registering a mirror is the person's decision, made on their desktop, which reaches each
 * server as a paired client. An agent's own `aster` CLI on the server is refused, so it cannot
 * widen where its Runs may go.
 */
export type ResearchMirrorAdminDeps = {
  store: ResearchMirrorStore
  access: ResearchMirrorPeerAccess | null
  now(): Date
  /** A Run of a revoked mirror stops coming back; the home end ends it with the reason. */
  onHomeRevoked?(mirrorId: string): Promise<void>
}

function requirePerson(caller: RpcCallerIdentity | undefined): void {
  if (caller?.kind === 'local-cli' || caller === undefined) {
    throw new ResearchRemoteRefusal(
      'Registering or revoking a mirror is the person’s decision; it is done from the Aster desktop (a card in the chat, or Settings → Research).'
    )
  }
}

function relayHost(access: ResearchMirrorPeerAccess | null): string | null {
  const url = access?.relayUrl()
  return url ? new URL(url).host : null
}

export async function listResearchMirrors(
  deps: ResearchMirrorAdminDeps
): Promise<ResearchMirrorList> {
  return {
    mirrors: (await deps.store.list()).map(researchMirrorListing),
    relayHost: relayHost(deps.access)
  }
}

/**
 * On the target (B): records that the home server may send this project's Runs into `base`, and
 * mints the credential it will use, which reaches the mirror methods and nothing else.
 */
export async function admitResearchMirror(
  deps: ResearchMirrorAdminDeps,
  params: unknown,
  caller: RpcCallerIdentity | undefined
): Promise<ResearchMirrorAdmitResult> {
  requirePerson(caller)
  const { id, terms } = researchMirrorAdmitParamsSchema.parse(params)
  if (!deps.access?.relayUrl()) {
    throw new ResearchRemoteRefusal(
      `Turn on phone access (your relay) on ${terms.target.label} first: the mirror is reached through it.`
    )
  }
  if ((await deps.store.list()).some((mirror) => mirror.id === id)) {
    throw new ResearchRemoteRefusal(`Mirror ${id} is already registered here.`)
  }
  // Why the real path: later checks compare resolved paths, so a link in `base` cannot move it.
  await mkdir(terms.base, { recursive: true, mode: 0o700 })
  const base = await realpath(terms.base)
  const minted = deps.access.mintMirrorPeer(
    `Mirror from ${terms.home.label} (${terms.project.name})`.slice(0, 120)
  )
  const record: ResearchMirrorRecord = {
    ...terms,
    base,
    id,
    createdAt: deps.now().toISOString(),
    role: 'target',
    peerDeviceId: minted.deviceId
  }
  try {
    await deps.store.update((mirrors) => [...mirrors, record])
  } catch (error) {
    deps.access.revokeMirrorPeer(minted.deviceId)
    throw error
  }
  return { mirror: researchMirrorListing(record), connection: minted.connection }
}

/** On the home server (A): keeps how to reach the target, once it is the person's own relay. */
export async function adoptResearchMirror(
  deps: ResearchMirrorAdminDeps,
  params: unknown,
  caller: RpcCallerIdentity | undefined
): Promise<{ mirror: ResearchMirrorListing }> {
  requirePerson(caller)
  const { mirror: given, connection } = researchMirrorAdoptParamsSchema.parse(params)
  const { role: _role, ...mirror } = given
  const own = deps.access?.relayUrl() ?? null
  if (!own) {
    throw new ResearchRemoteRefusal(
      `Turn on phone access (your relay) on ${mirror.home.label} first, with the same relay as ${mirror.target.label}.`
    )
  }
  if (!isOnSameRelay(connection.endpoint, own)) {
    throw new ResearchRemoteRefusal(
      `${mirror.target.label} is on a different relay than ${mirror.home.label}. A mirror only goes through your own relay: turn phone access on both servers with the same relay URL.`
    )
  }
  const record: ResearchMirrorRecord = { ...mirror, role: 'home', connection }
  await deps.store.update((mirrors) => [
    ...mirrors.filter((item) => !(item.id === mirror.id && item.role === 'home')),
    record
  ])
  return { mirror: researchMirrorListing(record) }
}

/** Either end: forgets the mirror; the target also revokes the credential at once. */
export async function revokeResearchMirror(
  deps: ResearchMirrorAdminDeps,
  params: unknown,
  caller: RpcCallerIdentity | undefined
): Promise<ResearchMirrorRevokeResult> {
  requirePerson(caller)
  const { id } = researchMirrorRevokeParamsSchema.parse(params)
  const removed: ResearchMirrorRecord[] = []
  await deps.store.update((mirrors) =>
    mirrors.filter((mirror) => {
      if (mirror.id !== id) {
        return true
      }
      removed.push(mirror)
      return false
    })
  )
  for (const mirror of removed) {
    if (mirror.role === 'target') {
      deps.access?.revokeMirrorPeer(mirror.peerDeviceId)
    } else {
      await deps.onHomeRevoked?.(mirror.id)
    }
  }
  return { revoked: removed.length > 0 }
}
