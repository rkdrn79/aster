import {
  listClaims,
  refreshClaim,
  scanUnbackedNumbers
} from '../../research-harness/research-claims.mjs'
import { auditClaimsWithStages } from '../../research-harness/research-evidence.mjs'
import { checkWriting } from '../../research-harness/research-writing-check.mjs'
import { listCodeFolders } from '../../research-harness/research-writing-context.mjs'
import {
  confirmWritingSkeleton,
  listWritingSkeletons,
  setWritingSkeleton
} from '../../research-harness/research-writing-skeleton.mjs'
import {
  researchUnbackedNumbersSchema,
  type ResearchClaimsAuditResult,
  type ResearchUnbackedNumbers
} from '../../shared/research/research-harness-results'
import {
  writingCheckShown,
  writingCodeFoldersSchema,
  writingSkeletonListSchema,
  writingSkeletonSchema,
  type WritingCheckResult,
  type WritingCodeFolder,
  type WritingSkeleton,
  type WritingSkeletonSection
} from '../../shared/research/research-writing-results'
import { locateResearchClaimsAudit, RESEARCH_UNBACKED_NUMBERS_SHOWN } from './research-claims-audit'
import { resolveResearchWorkspacePath, type ResearchProjectRoot } from './research-project-files'

// The paper's records on the host that owns the workspace: the claims audit and the writing check,
// in the same shapes the desktop's `researchHarness:*` IPC returns, through the bundled harness.

/** `researchHarness:claimsAudit`: each claim's status and stage, with its line in the paper. */
export async function auditResearchHostClaims(
  root: ResearchProjectRoot
): Promise<ResearchClaimsAuditResult> {
  return locateResearchClaimsAudit(root.path, await auditClaimsWithStages(root.path), () =>
    listClaims(root.path)
  )
}

/** `researchHarness:claimsScan`: result-like numbers no claim backs, the first 200. */
export async function scanResearchHostClaims(
  root: ResearchProjectRoot
): Promise<ResearchUnbackedNumbers> {
  const scan = researchUnbackedNumbersSchema.parse(await scanUnbackedNumbers(root.path))
  return { ...scan, unbacked: scan.unbacked.slice(0, RESEARCH_UNBACKED_NUMBERS_SHOWN) }
}

/** `researchHarness:claimsRefresh`: re-records a claim once its paper line was updated. */
export async function refreshResearchHostClaim(
  root: ResearchProjectRoot,
  claim: string
): Promise<void> {
  await refreshClaim(root.path, claim)
}

/** `researchHarness:writingCheck`; a named file must be inside the workspace. */
export async function checkResearchHostWriting(
  root: ResearchProjectRoot,
  file: string | undefined
): Promise<WritingCheckResult> {
  if (file) {
    await resolveResearchWorkspacePath(root, file)
  }
  return writingCheckShown(await checkWriting(root.path, { file: file ?? null }))
}

export async function listResearchHostSkeletons(
  root: ResearchProjectRoot
): Promise<WritingSkeleton[]> {
  return writingSkeletonListSchema.parse(await listWritingSkeletons(root.path)).skeletons
}

/** The person's own lines in a section's skeleton. */
export async function setResearchHostSkeleton(
  root: ResearchProjectRoot,
  input: { section: WritingSkeletonSection; lines: Record<string, string>; notes?: string }
): Promise<WritingSkeleton> {
  return writingSkeletonSchema.parse(
    await setWritingSkeleton(root.path, input.section, {
      lines: input.lines,
      ...(input.notes === undefined ? {} : { notes: input.notes }),
      by: 'user'
    })
  )
}

export async function confirmResearchHostSkeleton(
  root: ResearchProjectRoot,
  section: WritingSkeletonSection
): Promise<WritingSkeleton> {
  return writingSkeletonSchema.parse(
    await confirmWritingSkeleton(root.path, section, { by: 'user' })
  )
}

export async function listResearchHostCodeFolders(
  root: ResearchProjectRoot
): Promise<WritingCodeFolder[]> {
  return writingCodeFoldersSchema.parse(await listCodeFolders(root.path)).folders
}
