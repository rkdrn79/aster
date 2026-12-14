import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { checkAgentLaunchModelPreferences } from '../../../shared/agent-launch-model-preferences'
import { narrowStructuredLaunchSeedOptions } from '../../../shared/native-chat-session-option-defaults'
import { createStructuredAgentSessionOperationId } from '../../../shared/structured-agent-session-mutation'
import { resolveProjectModelRoute } from '../../../research-harness/research-model-chains-file.mjs'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/structured-agent-session-registry'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/structured-agent-session-host'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { commitStructuredAgentSessionLaunchPrompt } from '../../runtime/rpc/methods/agent-launch-structured-prompt'
import { createStructuredAgentSessionForWorktree } from '../../runtime/rpc/methods/structured-agent-session-create'
import { registerModelRoute } from '../../runtime/structured-model-fallback-install'
import type {
  GraphAgentCheck,
  GraphAgentLaunch,
  GraphAgentLaunchInput
} from './research-graph-advance'

// Agent nodes run as Aster-launched background chats on the host that owns the project, the way
// orchestration starts a structured worker, but with the O3 chain for the node's kind of work:
// the model comes from `model resolve`, and the chain is registered on the chat so a refused model
// moves down it on its own. Why not `orchestration worker-start`: it needs a coordinator bound to a
// Task Run and has no chain fallback; why not the renderer's `launchRoutedResearchChat`: it needs a
// desktop window, and orcad schedules graphs with the Mac off.

export type GraphAgentLauncherOptions = {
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
async function workspaceSelectorFor(runtime: OrcaRuntimeService, project: string): Promise<string> {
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

export function createGraphAgentLauncher(options: GraphAgentLauncherOptions): {
  launchAgent: (input: GraphAgentLaunchInput) => Promise<GraphAgentLaunch>
  checkAgent: (sessionId: string) => Promise<GraphAgentCheck>
} {
  async function launchAgent(input: GraphAgentLaunchInput): Promise<GraphAgentLaunch> {
    const runtime = options.runtime()
    if (!runtime) {
      return { ok: false, reason: 'the host runtime is not ready', providerError: false }
    }
    const route = await resolveProjectModelRoute(input.project, {
      category: input.category,
      provider: input.provider,
      attempt: input.routeAttempt,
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
    const caller = { callerKey: `trusted-local:research-graph:${input.graphId}` }
    const sessionId = input.sessionId
    const created = await createStructuredAgentSessionForWorktree({
      runtime,
      ensureHost: async () => {
        await runtime.ensureStructuredAgentSessionHost()
        return requireHost()
      },
      caller,
      envelope: {
        sessionId,
        clientOperationId: createStructuredAgentSessionOperationId(randomUUID),
        expectedRuntimeFence: null,
        payloadFingerprint: ''
      },
      worktree,
      agent: input.provider,
      ...(seeded ? { options: seeded } : {}),
      // A graph worker is background work; it never takes the person's focus.
      activate: false
    })
    if (!created.ok) {
      return { ok: false, reason: created.refusal.message.slice(0, 200), providerError: true }
    }
    const host = requireHost()
    const sent = await commitStructuredAgentSessionLaunchPrompt({
      host,
      caller,
      sessionId: created.value.sessionId,
      fence: created.value.fence,
      text: input.prompt(input.provider)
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

  async function checkAgent(sessionId: string): Promise<GraphAgentCheck> {
    const host = getStructuredAgentSessionHost()
    const summary = host?.readStatusSummary(sessionId)
    if (!summary) {
      return { state: 'missing', outcome: null }
    }
    if (summary.status !== 'idle') {
      return { state: 'working', outcome: null }
    }
    return { state: 'idle', outcome: summary.turnOutcome ?? null }
  }

  return { launchAgent, checkAgent }
}
