import { createHash } from 'node:crypto'
import type { GraphNodeView } from '../../../research-harness/research-graph-state.mjs'
import { RESEARCH_RECORD_CHANGED_CODE } from '../../../shared/research/research-inbox'
import type { ResearchProposal } from '../../../shared/research/research-proposals'
import type { WritingSkeletonSection } from '../../../shared/research/research-writing-results'
import { listResearchHostMemory } from '../research-host-records-memory'
import { auditResearchHostClaims, listResearchHostSkeletons } from '../research-host-records-paper'
import type { ResearchProjectRoot } from '../research-project-files'
import { listResearchProjectProposals } from '../research-project-decisions'

// Decision binding (docs/ASTER-MAC-OFF.md §2): a decide call may carry the record's hash as the
// person saw it, and the host refuses it when the record changed since, so an approval never lands
// on a proposal an agent rewrote after it was read. The hash is of the record exactly as the
// host's list method shows it; the inbox derives `contentHash` with the same functions.

/** Refused because the record changed after it was listed; the RPC layer passes the code on. */
export class ResearchRecordChangedError extends Error {
  readonly code = RESEARCH_RECORD_CHANGED_CODE

  constructor(what: string) {
    super(
      `${what} changed after you saw it, so nothing was recorded. Look at it again, then decide.`
    )
    this.name = 'ResearchRecordChangedError'
  }
}

/** Object keys sorted and `undefined` fields dropped, so equal records hash equal. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical)
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, field]) => field !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, field]) => [key, canonical(field)])
    )
  }
  return value
}

/** The hash a client echoes back as `expectedHash` (`RESEARCH_CONTENT_HASH_PATTERN`). */
export function researchContentHash(record: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonical(record ?? null)))
    .digest('hex')
    .slice(0, 32)
}

/**
 * No `expectedHash`: the caller binds nothing (desktop cards, older phones). Otherwise the record
 * must still exist and hash the same.
 */
export function requireUnchangedRecord(
  expectedHash: string | undefined,
  current: unknown,
  what: string
): void {
  if (expectedHash === undefined) {
    return
  }
  if (current === undefined || current === null || researchContentHash(current) !== expectedHash) {
    throw new ResearchRecordChangedError(what)
  }
}

/** A graph node as `researchGraph.list` shows it, less the clock-driven `stuckSeconds`. */
export function graphNodeAsBound<T extends Pick<GraphNodeView, 'stuckSeconds'>>(
  node: T
): Omit<T, 'stuckSeconds'> {
  const { stuckSeconds: _clock, ...bound } = node
  return bound
}

export async function proposalAsListed(
  root: ResearchProjectRoot,
  experiment: string,
  id: string
): Promise<ResearchProposal | null> {
  const { proposals } = await listResearchProjectProposals(root, { experiment, state: 'all' })
  return proposals.find((proposal) => proposal.id === id) ?? null
}

export async function memoryAsListed(root: ResearchProjectRoot, id: string): Promise<unknown> {
  const { records } = await listResearchHostMemory(root, 'all')
  return records.find((record) => record.id === id) ?? null
}

export async function skeletonAsListed(
  root: ResearchProjectRoot,
  section: WritingSkeletonSection
): Promise<unknown> {
  return (await listResearchHostSkeletons(root)).find((item) => item.section === section) ?? null
}

export async function claimAsListed(root: ResearchProjectRoot, claim: string): Promise<unknown> {
  return (await auditResearchHostClaims(root)).claims.find((item) => item.id === claim) ?? null
}
