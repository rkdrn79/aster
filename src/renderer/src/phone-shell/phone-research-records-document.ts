import {
  emptyResearchDocument,
  type ExperimentRecord,
  type ResearchDocument
} from '../../../shared/research/research-records'
import type { PhoneResearchOverview } from './phone-research-overviews'

/** One workspace the phone shows: where it lives on its server and what its catalog lists. */
export type PhoneRecordsWorkspace = {
  workspaceId: string
  workspacePath: string
  hostId: string
  projectId: string | null
  experiments: { slug: string; name: string }[]
}

// FNV-1a over the identity, spread into four words and shaped as a version 4 UUID, so an
// Experiment keeps one id for as long as the same catalog entry exists on the same server.
function hashWord(text: string, seed: number): number {
  let hash = (0x811c9dc5 ^ seed) >>> 0
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0
  }
  return hash
}

export function derivedExperimentId(hostId: string, workspaceId: string, slug: string): string {
  const identity = JSON.stringify([hostId, workspaceId, slug])
  const hex = [1, 2, 3, 4]
    .map((seed) => hashWord(identity, seed).toString(16).padStart(8, '0'))
    .join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/**
 * A read-only research document from what the paired server's catalogs list: one Experiment per
 * catalog entry of every workspace, which is what the in-chat cards need to find the Experiment a
 * proposal belongs to. Revision follows `revision`, so a page listening for changes takes it.
 */
export function buildPhoneResearchDocument(
  workspaces: readonly PhoneRecordsWorkspace[],
  revision: number,
  now: string
): ResearchDocument {
  const experiments: ExperimentRecord[] = workspaces.flatMap((workspace) =>
    workspace.experiments.map((experiment) => ({
      id: derivedExperimentId(workspace.hostId, workspace.workspaceId, experiment.slug),
      name: experiment.name.trim() || experiment.slug,
      projectId: workspace.projectId,
      workspaceId: workspace.workspaceId,
      workspacePath: workspace.workspacePath,
      hostId: workspace.hostId,
      catalogSlug: experiment.slug,
      archived: false,
      createdAt: now,
      updatedAt: now
    }))
  )
  return { ...emptyResearchDocument(), revision, experiments }
}

export function catalogExperimentsOf(
  overview: PhoneResearchOverview | undefined
): { slug: string; name: string }[] {
  return overview?.status === 'ready'
    ? overview.result.experiments.map(({ slug, name }) => ({ slug, name }))
    : []
}
