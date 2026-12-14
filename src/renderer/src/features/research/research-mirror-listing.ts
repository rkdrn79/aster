import { getIntlLocale, translate } from '@/i18n/i18n'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { RuntimeRpcCallError } from '@/runtime/runtime-rpc-result'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import type {
  ResearchMirror,
  ResearchMirrorList,
  ResearchMirrorListing,
  ResearchMirrorRevokeResult
} from '../../../../shared/research/research-mirror'
import { researchErrorText } from './research-error-text'
import type { ResearchMirrorCall } from './research-mirror-registration'

// The mirrors the person registered, as every server they can reach lists them. Both ends of a
// mirror keep it, so one mirror is one row, revoked on every server that holds it.

/** A runtime whose mirrors are read: this computer or one of the person's servers. */
export type ResearchMirrorSource = { key: string; name: string; target: RuntimeClientTarget }

export type ResearchMirrorRow = {
  mirror: ResearchMirror
  /** The runtimes that list it, so revoking reaches both ends. */
  holders: ResearchMirrorSource[]
}

export type ResearchMirrorOverview = {
  rows: ResearchMirrorRow[]
  /** Servers that could not be read, by name; their mirrors may be missing above. */
  unreachable: string[]
}

const LIST_TIMEOUT_MS = 10_000

const listMirrors: ResearchMirrorCall = (target, method, params) =>
  callRuntimeRpc(target, method, params, { timeoutMs: LIST_TIMEOUT_MS })

/** One row per mirror id, newest first, with every runtime that lists it. */
export function groupResearchMirrors(
  reads: readonly { source: ResearchMirrorSource; mirrors: readonly ResearchMirrorListing[] }[]
): ResearchMirrorRow[] {
  const rows = new Map<string, ResearchMirrorRow>()
  for (const { source, mirrors } of reads) {
    for (const listing of mirrors) {
      const { role: _role, ...mirror } = listing
      const row = rows.get(mirror.id)
      if (!row) {
        rows.set(mirror.id, { mirror, holders: [source] })
      } else if (!row.holders.some((holder) => holder.key === source.key)) {
        row.holders.push(source)
      }
    }
  }
  return [...rows.values()].sort(
    (a, b) => Date.parse(b.mirror.createdAt) - Date.parse(a.mirror.createdAt)
  )
}

/** A server that predates mirrors has none; that is not a failure to read it. */
function predatesMirrors(cause: unknown): boolean {
  return cause instanceof RuntimeRpcCallError && cause.code === 'method_not_found'
}

/** Reads every source at once; one that cannot be reached is named, not fatal. */
export async function loadResearchMirrors(
  sources: readonly ResearchMirrorSource[],
  call: ResearchMirrorCall = listMirrors
): Promise<ResearchMirrorOverview> {
  const settled = await Promise.all(
    sources.map(async (source) => {
      try {
        const list = await call<ResearchMirrorList>(source.target, 'researchMirror.list', undefined)
        return { source, mirrors: list.mirrors }
      } catch (cause) {
        return predatesMirrors(cause) ? { source, mirrors: [] } : { source, mirrors: null }
      }
    })
  )
  return {
    rows: groupResearchMirrors(
      settled.flatMap((read) =>
        read.mirrors ? [{ source: read.source, mirrors: read.mirrors }] : []
      )
    ),
    unreachable: settled.filter((read) => read.mirrors === null).map((read) => read.source.name)
  }
}

/**
 * Revokes the mirror on every runtime that lists it. Fails only when none of them took it back;
 * the names of those that did not are returned, so the row can say where it is left.
 */
export async function revokeResearchMirror(
  row: ResearchMirrorRow,
  call: ResearchMirrorCall = listMirrors
): Promise<{ left: string[] }> {
  const results = await Promise.all(
    row.holders.map(async (holder) => {
      try {
        await call<ResearchMirrorRevokeResult>(holder.target, 'researchMirror.revoke', {
          id: row.mirror.id
        })
        return { holder, error: null }
      } catch (cause) {
        return { holder, error: researchErrorText(cause) }
      }
    })
  )
  const failed = results.filter((result) => result.error !== null)
  if (failed.length === results.length && failed[0]) {
    throw new Error(failed[0].error ?? '')
  }
  return { left: failed.map((result) => result.holder.name) }
}

/** `up to 4 GPUs · 12 h`; null when the mirror sets no cap. */
export function researchMirrorCapsText(
  mirror: Pick<ResearchMirror, 'maxGpus' | 'maxHours'>
): string | null {
  const gpus =
    mirror.maxGpus === null
      ? null
      : mirror.maxGpus === 0
        ? translate('research.mirrors.noGpus', 'no GPUs')
        : translate('research.mirrors.upToGpus', 'up to {{count}} GPUs', {
            count: mirror.maxGpus,
            defaultValue_one: 'up to {{count}} GPU'
          })
  const hours =
    mirror.maxHours === null
      ? null
      : translate('research.mirrors.hours', '{{hours}} h', { hours: mirror.maxHours })
  const parts = [gpus, hours].filter((part): part is string => part !== null)
  return parts.length > 0 ? parts.join(' · ') : null
}

/** The day the mirror was registered, in the UI language. */
export function researchMirrorDateText(createdAt: string): string {
  const date = new Date(createdAt)
  return Number.isNaN(date.getTime())
    ? createdAt
    : date.toLocaleDateString(getIntlLocale(), { dateStyle: 'medium' })
}
