import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { checkAgentLaunchModelPreferences } from '../../../shared/agent-launch-model-preferences'
import { withAsterSkillInvocation } from '../../../shared/aster-skill-catalog'
import type { ModelWorkCategory } from '../../../shared/model-work-categories'
import { pickReviewProvider } from '../../../shared/model-work-categories'
import { narrowStructuredLaunchSeedOptions } from '../../../shared/native-chat-session-option-defaults'
import {
  claudeSignInState,
  codexSignInState,
  type ProviderSignInState
} from '../../../shared/provider-sign-in-state'
import { createStructuredAgentSessionOperationId } from '../../../shared/structured-agent-session-mutation'
import { isTuiAgentEnabled } from '../../../shared/tui-agent-selection'
import { resolveProjectModelRoute } from '../../../research-harness/research-model-chains-file.mjs'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/structured-agent-session-registry'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/structured-agent-session-host'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { commitStructuredAgentSessionLaunchPrompt } from '../../runtime/rpc/methods/agent-launch-structured-prompt'
import { createStructuredAgentSessionForWorktree } from '../../runtime/rpc/methods/structured-agent-session-create'
import { registerModelRoute } from '../../runtime/structured-model-fallback-install'

// Aster's own workers on the host that owns the project (orcad on a server, the desktop's main
// process for this computer's projects), so they start with no desktop window: the graph's agent
// nodes, the art director, and what a phone starts. Every one is a background chat that never takes
// the person's focus, on the model the O3 chain gives its kind of work, with the chain registered
// on the chat so a provider that refuses its model moves it down the chain by itself.
//
// Why not `orchestration worker-start`: it needs a coordinator bound to a Task Run and has no chain
// fallback. Why not the renderer's `launchRoutedResearchChat`: it needs a desktop window.

export type HostWorkerProvider = 'claude' | 'codex'

export type HostWorkerLaunchInput = {
  /** Absolute project root on this host. */
  project: string
  /** The caller's kind and id, `research-graph:<graph>` or `research-worker:<kind>`: the chat's
   *  launch identity on this host. */
  origin: string
  /** The chat's id when the caller records it before the chat starts (the graph scheduler). */
  sessionId?: string
  category: ModelWorkCategory
  provider: HostWorkerProvider
  /** The O3 chain entry to start on: 0 first, higher after a refused model. */
  routeAttempt?: number
  /** Builds the task for the provider that actually starts. */
  prompt: (provider: string) => string
  /** The `aster-*` skill the job runs under; its explicit call opens the prompt (`/aster-figures`). */
  skill?: string | null
}

export type HostWorkerLaunch =
  | { ok: true; sessionId: string; agent: HostWorkerProvider; model: string | null }
  | { ok: false; reason: string; providerError: boolean }

export type HostWorkerLauncherOptions = {
  runtime: () => OrcaRuntimeService | null
  /** The person's model chains from Settings, pushed to this host (O3). */
  userChains: () => unknown
}

function requireHost(): StructuredAgentSessionHost {
  const host = getStructuredAgentSessionHost()
  if (!host) {
    throw new Error('structured_agent_session_unsupported')
  }
  return host
}

/** The registered workspace holding the project: the project folder or its nearest ancestor. */
export async function workspaceSelectorFor(
  runtime: OrcaRuntimeService,
  project: string
): Promise<string> {
  for (let folder = project; ; folder = path.dirname(folder)) {
    try {
      const target = await runtime.resolveRuntimeFileTarget(`path:${folder}`)
      return `id:${target.worktree.id}`
    } catch {
      if (path.dirname(folder) === folder) {
        throw new Error(`no Aster workspace holds ${project}`)
      }
    }
  }
}

export function createHostWorkerLauncher(options: HostWorkerLauncherOptions): {
  launch: (input: HostWorkerLaunchInput) => Promise<HostWorkerLaunch>
  checkSession: (sessionId: string) => HostWorkerSessionState
} {
  async function launch(input: HostWorkerLaunchInput): Promise<HostWorkerLaunch> {
    const runtime = options.runtime()
    if (!runtime) {
      return { ok: false, reason: 'the host runtime is not ready', providerError: false }
    }
    const route = await resolveProjectModelRoute(input.project, {
      category: input.category,
      provider: input.provider,
      attempt: input.routeAttempt ?? 0,
      userChains: options.userChains()
    })
    if (route.exhausted) {
      return {
        ok: false,
        reason: `the ${input.provider} chain for ${input.category} is used up`,
        providerError: true
      }
    }
    let seeded: Record<string, string> | undefined
    for (const effort of route.effort ? [route.effort, undefined] : [undefined]) {
      if (!route.model || seeded) {
        break
      }
      const checked = checkAgentLaunchModelPreferences({
        agent: input.provider,
        model: route.model,
        ...(effort ? { effort } : {})
      })
      if ('preferences' in checked) {
        seeded = narrowStructuredLaunchSeedOptions(checked.preferences)
      }
    }
    const worktree = await workspaceSelectorFor(runtime, input.project)
    const caller = { callerKey: `trusted-local:${input.origin}` }
    const created = await createStructuredAgentSessionForWorktree({
      runtime,
      ensureHost: async () => {
        await runtime.ensureStructuredAgentSessionHost()
        return requireHost()
      },
      caller,
      envelope: {
        sessionId: input.sessionId ?? randomUUID(),
        clientOperationId: createStructuredAgentSessionOperationId(randomUUID),
        expectedRuntimeFence: null,
        payloadFingerprint: ''
      },
      worktree,
      agent: input.provider,
      ...(seeded ? { options: seeded } : {}),
      // A worker is background work; it never takes the person's focus.
      activate: false
    })
    if (!created.ok) {
      return { ok: false, reason: created.refusal.message.slice(0, 200), providerError: true }
    }
    const host = requireHost()
    const prompt = input.prompt(input.provider)
    const sent = await commitStructuredAgentSessionLaunchPrompt({
      host,
      caller,
      sessionId: created.value.sessionId,
      fence: created.value.fence,
      text: input.skill ? withAsterSkillInvocation(prompt, input.provider, input.skill) : prompt
    })
    if (!sent) {
      return { ok: false, reason: 'the worker chat did not take its task', providerError: false }
    }
    if (route.model && route.entries.length) {
      await registerModelRoute(host, created.value.sessionId, {
        category: input.category,
        provider: input.provider,
        chain: route.entries,
        index: route.attempt
      }).catch(() => undefined)
    }
    return {
      ok: true,
      sessionId: created.value.sessionId,
      agent: input.provider,
      model: route.model
    }
  }

  return { launch, checkSession: readHostWorkerSession }
}

/** What a worker's chat is doing now, as the host's chat record says. */
export type HostWorkerSessionState = {
  state: 'working' | 'idle' | 'missing'
  /** The last turn's verdict while idle: success, failure, cancellation, ... */
  outcome: string | null
}

export function readHostWorkerSession(sessionId: string): HostWorkerSessionState {
  const summary = getStructuredAgentSessionHost()?.readStatusSummary(sessionId)
  if (!summary) {
    return { state: 'missing', outcome: null }
  }
  if (summary.status !== 'idle') {
    return { state: 'working', outcome: null }
  }
  return { state: 'idle', outcome: summary.turnOutcome ?? null }
}

// ---------------------------------------------------------------------------------------------
// Which provider a worker starts on.

export type HostProviderSignIns = {
  claude: ProviderSignInState
  codex: ProviderSignInState
}

/**
 * Whether Claude and Codex are signed in on this host, from its own account snapshot. Anything
 * that cannot be read is unknown, which never blocks a provider.
 */
export function readHostProviderSignIns(runtime: OrcaRuntimeService): HostProviderSignIns {
  try {
    const snapshot = runtime.getAccountsSnapshot()
    return {
      claude: claudeSignInState({
        accounts: snapshot.claude,
        limits: snapshot.rateLimits?.claude
      }),
      codex: codexSignInState({ accounts: snapshot.codex, limits: snapshot.rateLimits?.codex })
    }
  } catch {
    return { claude: 'unknown', codex: 'unknown' }
  }
}

/**
 * The provider a cross-model reviewer of work by `author` starts on: another one when one is on
 * and not known to be signed out on this host (F1's check), else the author's own.
 */
export function reviewerProviderOnHost(
  author: string,
  input: { signIns: HostProviderSignIns; disabledAgents?: Iterable<unknown> | null }
): { provider: HostWorkerProvider; differs: boolean } {
  const available = (['claude', 'codex'] as const).filter(
    (provider) =>
      isTuiAgentEnabled(provider, input.disabledAgents) && input.signIns[provider] !== 'signed-out'
  )
  const picked = pickReviewProvider(author, available)
  // Why a check: the chain table knows more providers than a worker chat starts on here.
  const provider =
    picked.provider === 'claude' || picked.provider === 'codex'
      ? picked.provider
      : author === 'codex'
        ? 'codex'
        : 'claude'
  return { provider, differs: picked.differsFromAuthor && provider !== author }
}

/** The person's default agent when it is one workers run on; Claude otherwise. */
export function hostWorkerAgent(defaultAgent: unknown): HostWorkerProvider {
  return defaultAgent === 'codex' ? 'codex' : 'claude'
}

/**
 * Starts on `first`; when that provider cannot start a chat here (not installed, signed out, its
 * chain used up), tries the other once, so a worker is not lost to one provider's trouble.
 */
export async function launchHostWorkerWithFallback(
  launcher: Pick<ReturnType<typeof createHostWorkerLauncher>, 'launch'>,
  first: HostWorkerProvider,
  input: Omit<HostWorkerLaunchInput, 'provider' | 'sessionId'>
): Promise<HostWorkerLaunch> {
  const result = await launcher.launch({ ...input, provider: first })
  if (result.ok || !result.providerError) {
    return result
  }
  const other: HostWorkerProvider = first === 'claude' ? 'codex' : 'claude'
  const retry = await launcher.launch({ ...input, provider: other })
  return retry.ok ? retry : { ...result, reason: `${result.reason}; ${other}: ${retry.reason}` }
}
