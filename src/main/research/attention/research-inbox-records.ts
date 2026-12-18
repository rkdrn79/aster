import type { ResearchInboxItem } from '../../../shared/research/research-inbox'
import { skeletonAwaitsPerson } from '../../../shared/research/research-writing-results'
import type { ResearchProposal } from '../../../shared/research/research-proposals'
import type {
  ResearchClaimsAuditResult,
  ResearchUnbackedNumbers
} from '../../../shared/research/research-harness-results'
import { findHomeMirror } from '../mirror/research-mirror-home'
import type { ResearchMirrorStore } from '../mirror/research-mirror-store'
import { listResearchHostMemory } from '../research-host-records-memory'
import { listResearchHostSkeletons } from '../research-host-records-paper'
import {
  listResearchProjectPlans,
  listResearchProjectProposals
} from '../research-project-decisions'
import type { ResearchProjectRoot } from '../research-project-files'
import { buildResearchInboxItem, type ResearchInboxTarget } from './research-inbox-items'

// The project's own records that wait on the person, as inbox items. Each item binds the record
// exactly as the method that decides it lists it (research-decision-binding.ts).

export type ResearchClaimsReading = {
  audit: ResearchClaimsAuditResult
  scan: ResearchUnbackedNumbers
}

export type ResearchRecordInboxDeps = {
  mirrors: ResearchMirrorStore
  /** The latest claim audit and scan; cached by the caller, since both read the paper. */
  claims: (root: ResearchProjectRoot) => Promise<ResearchClaimsReading | null>
}

type Collected = { items: ResearchInboxItem[]; problems: string[] }

function keep(items: ResearchInboxItem[], item: ResearchInboxItem | null): void {
  if (item) {
    items.push(item)
  }
}

/**
 * A mirror card stays in the inbox while pending, and also when it was approved with no mirror
 * behind it (a phone approved it before hosts refused that): registering it is still owed.
 */
async function proposalItem(
  proposal: ResearchProposal,
  target: ResearchInboxTarget,
  mirrors: ResearchMirrorStore
): Promise<ResearchInboxItem | null> {
  const common = {
    key: `${proposal.experiment}/${proposal.id}`,
    title: proposal.title,
    at: proposal.at,
    record: proposal
  }
  const ids = { experiment: proposal.experiment, proposal: proposal.id }
  if (proposal.mirror) {
    const owed =
      proposal.state === 'pending' ||
      (proposal.state === 'approved' &&
        !(await findHomeMirror(mirrors, {
          project: proposal.mirror.project.homePath,
          server: proposal.mirror.server
        })))
    return owed
      ? buildResearchInboxItem('mirror', target, {
          ...common,
          ref: { ...ids, server: proposal.mirror.server }
        })
      : null
  }
  if (proposal.state !== 'pending') {
    return null
  }
  return proposal.placement
    ? buildResearchInboxItem('placement', target, { ...common, ref: ids })
    : buildResearchInboxItem('proposal', target, { ...common, ref: ids })
}

async function claimItems(
  reading: ResearchClaimsReading,
  target: ResearchInboxTarget
): Promise<ResearchInboxItem[]> {
  const items: ResearchInboxItem[] = []
  for (const claim of reading.audit.claims) {
    if (claim.status === 'mismatch') {
      keep(
        items,
        buildResearchInboxItem('claim-mismatch', target, {
          key: claim.id,
          ref: {
            claim: claim.id,
            file: claim.location?.file ?? null,
            line: claim.location?.line ?? null
          },
          title: claim.text,
          at: '',
          record: claim
        })
      )
    }
  }
  const byFile = Map.groupBy(reading.scan.unbacked, (entry) => entry.file)
  for (const [file, entries] of byFile) {
    keep(
      items,
      buildResearchInboxItem('claim-unbacked', target, {
        key: file,
        ref: { file, count: entries.length },
        title: `${entries.length} number${entries.length === 1 ? '' : 's'} with no record in ${file}`,
        words: { key: 'claim-unbacked', params: { count: entries.length, file } },
        at: '',
        record: { file, entries }
      })
    )
  }
  return items
}

/** Every record of one project that waits on the person; a source that fails is reported. */
export async function researchRecordInboxItems(
  root: ResearchProjectRoot,
  target: ResearchInboxTarget,
  deps: ResearchRecordInboxDeps
): Promise<Collected> {
  const collected: Collected = { items: [], problems: [] }
  const source = async (label: string, read: () => Promise<ResearchInboxItem[]>) => {
    try {
      collected.items.push(...(await read()))
    } catch (error) {
      collected.problems.push(`${label}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  await source('proposals', async () => {
    const { proposals, unreadable } = await listResearchProjectProposals(root, { state: 'all' })
    collected.problems.push(...unreadable.map((entry) => `${entry.experiment}: ${entry.reason}`))
    const items: ResearchInboxItem[] = []
    for (const proposal of proposals) {
      keep(items, await proposalItem(proposal, target, deps.mirrors))
    }
    return items
  })
  await source('plans', async () => {
    const items: ResearchInboxItem[] = []
    for (const plan of (await listResearchProjectPlans(root)).plans) {
      if (plan.status === 'submitted') {
        keep(
          items,
          buildResearchInboxItem('plan', target, {
            key: plan.id,
            ref: { plan: plan.id, revision: plan.revision },
            title: plan.title,
            at: plan.updatedAt ?? '',
            record: plan
          })
        )
      }
    }
    return items
  })
  await source('memory', async () => {
    const items: ResearchInboxItem[] = []
    for (const record of (await listResearchHostMemory(root, 'all')).records) {
      if (record.state === 'pending') {
        keep(
          items,
          buildResearchInboxItem('memory', target, {
            key: record.id,
            ref: { memory: record.id },
            title: record.summary,
            at: record.createdAt,
            record
          })
        )
      }
    }
    return items
  })
  await source('writing skeletons', async () => {
    const items: ResearchInboxItem[] = []
    for (const skeleton of await listResearchHostSkeletons(root)) {
      // Why not the person's own drafts: only what an agent wrote waits on their confirm. Why
      // `review`: an agent's plan the person never asked to check is not theirs to decide.
      if (skeletonAwaitsPerson(skeleton) && skeleton.updatedBy !== 'user') {
        keep(
          items,
          buildResearchInboxItem('skeleton', target, {
            key: skeleton.section,
            ref: { section: skeleton.section },
            title: `Confirm the ${skeleton.section} outline`,
            words: { key: 'skeleton', params: { section: skeleton.section } },
            at: skeleton.updatedAt ?? '',
            record: skeleton
          })
        )
      }
    }
    return items
  })
  await source('claims', async () => {
    const reading = await deps.claims(root)
    return reading ? claimItems(reading, target) : []
  })
  return collected
}
