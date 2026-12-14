import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspace-record-selectors'
import { findWorktreeById } from '@/store/slices/worktree-helpers'
import { getExecutionHostIdForWorktree } from '@/lib/worktree-runtime-owner'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { structuredAgentSessionTargetForHost } from '@/runtime/structured-agent-session-owner'
import { parseExecutionHostId } from '../../../../shared/execution-host'
import {
  normalizeChainTable,
  pickReviewProvider,
  resolveModelRoute,
  validateChainsDocument,
  type ModelChainTable,
  type ModelRoute,
  type ModelWorkCategory,
  type ModelWorkProvider,
  type ProjectChainsReport
} from '../../../../shared/model-work-categories'
import { RESEARCH_RECORD_ROOTS } from '../../../../shared/research/research-run-reference'
import { isTuiAgentEnabled } from '../../../../shared/tui-agent-selection'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { readProjectText, type ProjectFileOwner } from './research-project-files'
import { readWorkerProviderSignIns, type WorkerProviderSignIns } from './research-provider-sign-in'

// Model by work, on the app side: which model a worker Aster starts gets, from Settings, the
// project's chain file and Aster's defaults, and the registration that lets the host move the worker
// to the next chain entry when the provider refuses its model.

/** The chain file under each record tree a project may use, newest layout first. */
const CHAIN_FILES = RESEARCH_RECORD_ROOTS.map((root) => `${root}/routing/model-chains.json`)

export type ProjectChains = { chains: ModelChainTable; report: ProjectChainsReport }

/** A workspace as a project folder, or null when the app does not know it. */
export function projectOwnerFor(workspaceId: string | null): ProjectFileOwner | null {
  const state = useAppStore.getState()
  const worktree = workspaceId
    ? findWorktreeById(selectWorktreesByRepo(state), workspaceId)
    : undefined
  return workspaceId && worktree
    ? {
        hostId: getExecutionHostIdForWorktree(state, workspaceId),
        workspaceId,
        workspacePath: worktree.path
      }
    : null
}

/** The active workspace as a project folder, or null when no workspace is active. */
export function activeProjectOwner(): ProjectFileOwner | null {
  return projectOwnerFor(useAppStore.getState().activeWorktreeId)
}

/** The project's chain file, read where the project is; an unusable one is ignored and reported. */
export async function readProjectChains(owner: ProjectFileOwner): Promise<ProjectChains> {
  for (const path of CHAIN_FILES) {
    let text: string
    try {
      text = await readProjectText(owner, path)
    } catch {
      continue
    }
    const report = (
      status: ProjectChainsReport['status'],
      problems: string[]
    ): ProjectChainsReport => ({
      status,
      path,
      problems
    })
    try {
      const checked = validateChainsDocument(JSON.parse(text))
      return checked.ok
        ? { chains: checked.categories, report: report('ok', []) }
        : { chains: {}, report: report('invalid', checked.problems) }
    } catch {
      return { chains: {}, report: report('invalid', ['the file is not valid JSON']) }
    }
  }
  return { chains: {}, report: { status: 'absent', path: CHAIN_FILES[0], problems: [] } }
}

function userChains(): ModelChainTable {
  return normalizeChainTable(useAppStore.getState().settings?.researchModelChains).categories
}

/** The route for `category` on `provider`, with the project file applied when `owner` is given. */
export async function resolveWorkerRoute(input: {
  category: ModelWorkCategory
  provider: ModelWorkProvider
  owner?: ProjectFileOwner | null
  attempt?: number
}): Promise<ModelRoute> {
  const project = input.owner ? await readProjectChains(input.owner).catch(() => null) : null
  return resolveModelRoute({
    category: input.category,
    provider: input.provider,
    attempt: input.attempt ?? 0,
    userChains: userChains(),
    ...(project ? { projectChains: project.chains, projectFile: project.report } : {})
  })
}

/**
 * The agents that are installed, on and not known to be signed out, by provider, for choosing a
 * reviewer from another one. `signIns` is what the worker's host says; a provider whose sign-in
 * cannot be read stays in, so only a clear signed-out answer takes it out.
 */
export function availableWorkerProviders(signIns?: WorkerProviderSignIns): ModelWorkProvider[] {
  const state = useAppStore.getState()
  const detected = new Set<string>(state.detectedAgentIds ?? [])
  return (['claude', 'codex'] as const).filter(
    (provider) =>
      detected.has(provider) &&
      isTuiAgentEnabled(provider, state.settings?.disabledTuiAgents) &&
      signIns?.[provider] !== 'signed-out'
  )
}

/** The provider a cross-model reviewer of work by `author` should use: another one when one is set up. */
export function reviewerProviderFor(
  author: TuiAgent,
  signIns?: WorkerProviderSignIns
): {
  provider: ModelWorkProvider
  differs: boolean
} {
  const picked = pickReviewProvider(author, availableWorkerProviders(signIns))
  const provider = picked.provider ?? (author === 'codex' ? 'codex' : 'claude')
  return { provider, differs: picked.differsFromAuthor }
}

/** `reviewerProviderFor`, with the sign-in of both providers read on the host the review runs on. */
export async function reviewerProviderForHost(
  author: TuiAgent,
  hostId: string
): Promise<{ provider: ModelWorkProvider; differs: boolean }> {
  return reviewerProviderFor(author, await readWorkerProviderSignIns(hostId))
}

/** Tells the host that owns the chat which chain it was routed on, so it can walk it on a refusal. */
export async function registerWorkerRoute(input: {
  hostId: string
  sessionId: string
  route: ModelRoute
  chain: { model: string; effort?: string }[]
}): Promise<void> {
  const host = parseExecutionHostId(input.hostId)
  const target = host ? structuredAgentSessionTargetForHost(host.id) : null
  if (!target || (input.route.provider !== 'claude' && input.route.provider !== 'codex')) {
    return
  }
  try {
    await callRuntimeRpc(target, 'researchModel.register', {
      sessionId: input.sessionId,
      category: input.route.category,
      provider: input.route.provider,
      chain: input.chain,
      index: input.route.attempt
    })
  } catch {
    // An older host does not know the method: the worker simply keeps its model on a refusal.
  }
}
