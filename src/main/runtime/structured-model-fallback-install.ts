import { existsSync } from 'node:fs'
import path from 'node:path'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../shared/agent-session-journal-types'
import { computeAgentSessionPayloadFingerprint } from '../../shared/agent-session-mutation-envelope'
import type { AgentSessionModelRouting } from '../../shared/agent-session-model-routing'
import {
  advanceAgentSessionModelRouting,
  writeAgentSessionModelRouting
} from './agent-session-record-model-routing'
import { appendModelRoute } from '../../research-harness/research-model-chains-file.mjs'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/structured-agent-session-host'
import { createHash } from 'node:crypto'
import { sendAgentTurn } from './orchestration/send-agent-turn'
import { mintAgentSessionOperationId } from './orchestration/structured-pointer-operation-id'
import { ModelFallbackRouter, type ModelFallbackHost } from './structured-model-fallback'

const SEND_BUDGET_MS = 5_000
const CALLER_PREFIX = 'trusted-local:model-fallback:'

/** `<13-digit ms>-<32 hex>`, derived: a retry of the same move names the same send, so the host replays it. */
function moveOperationId(sessionId: string, key: string, now: number): string {
  const digest = createHash('sha256').update(`${sessionId}:${key}`).digest('hex').slice(0, 32)
  return `${String(Math.max(0, Math.trunc(now))).padStart(13, '0')}-${digest}`
}

/** The project the chat works in, or null when its folder is not a research project. */
async function researchProjectOf(
  host: StructuredAgentSessionHost,
  sessionId: string
): Promise<string | null> {
  const workspaceId = host.deps.store.getRecord(sessionId)?.location.workspaceId
  if (!workspaceId) {
    return null
  }
  const folder = await host.deps.resolveWorkspacePath?.(workspaceId)
  if (!folder) {
    return null
  }
  return findResearchProject(folder)
}

/** The nearest folder at or above `folder` that holds a research catalog (`.aster/` or the older `research/`). */
export function findResearchProject(folder: string): string | null {
  for (let current = path.resolve(folder); ; current = path.dirname(current)) {
    if (
      ['.aster', 'research'].some((root) => existsSync(path.join(current, root, 'project.json')))
    ) {
      return current
    }
    if (path.dirname(current) === current) {
      return null
    }
  }
}

/** The router's view of the real host. */
export function modelFallbackHostFor(host: StructuredAgentSessionHost): ModelFallbackHost {
  const store = host.deps.store
  const fenceOf = (sessionId: string): number => store.getRecord(sessionId)?.lease.runtimeFence ?? 0
  const caller = (sessionId: string) => ({ callerKey: `${CALLER_PREFIX}${sessionId}` })
  const setOption = async (sessionId: string, key: string, value: string): Promise<boolean> => {
    const result = await host.setOption(caller(sessionId), {
      envelope: {
        sessionId,
        clientOperationId: mintAgentSessionOperationId(Date.now()),
        expectedRuntimeFence: fenceOf(sessionId),
        payloadFingerprint: computeAgentSessionPayloadFingerprint({
          method: 'agentSession.setOption',
          sessionId,
          fields: { key, value }
        })
      },
      key,
      value
    })
    return result.ok
  }
  return {
    getRouting: (sessionId) => store.getRecord(sessionId)?.routing ?? null,
    advanceRouting: (sessionId, expectedIndex, next) =>
      advanceAgentSessionModelRouting(store, sessionId, expectedIndex, next),
    readJournal: async (sessionId) => {
      const journal = await host.conversationJournal(sessionId)
      return journal.readInOrder(() => journal.snapshot())
    },
    setModel: async (sessionId, model, effort) =>
      (await setOption(sessionId, 'model', model)) &&
      (effort === null || (await setOption(sessionId, 'effort', effort))),
    sendRequest: async (sessionId, key, text) => {
      const outcome = await sendAgentTurn({
        kind: 'structured-session',
        host,
        sessionId,
        callerKey: `${CALLER_PREFIX}${sessionId}`,
        budgetMs: SEND_BUDGET_MS,
        turn: {
          body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text }] },
          operationId: moveOperationId(sessionId, key, Date.now()),
          expectedRuntimeFence: fenceOf(sessionId),
          delivery: 'queue'
        }
      })
      return outcome.kind !== 'refused'
    },
    note: async (sessionId, text) => {
      const journal = await host.conversationJournal(sessionId)
      await journal.appendItem(
        { provider: 'orca', clientMessageId: `model-fallback:${sessionId}:${Date.now()}` },
        { kind: 'status', text, tone: 'warning' },
        { fence: fenceOf(sessionId), turnScope: AGENT_JOURNAL_THREAD_SCOPE }
      )
    },
    logRoute: async (sessionId, record) => {
      const project = await researchProjectOf(host, sessionId).catch(() => null)
      if (project) {
        await appendModelRoute(project, { ...record, session: sessionId }).catch(() => null)
      }
    },
    warn: (message, fields) => host.deps.logger.warn(message, fields)
  }
}

let installed: ModelFallbackRouter | null = null

/**
 * Starts the fallback on a host: a failed turn on a routed worker is read back and, when the provider
 * refused the model, moved to the next chain entry. Lives as long as the host.
 */
export function installStructuredModelFallback(
  host: StructuredAgentSessionHost
): ModelFallbackRouter {
  const router = new ModelFallbackRouter(modelFallbackHostFor(host))
  installed = router
  host.subscribeTurnCompletions({
    id: 'model-fallback',
    emit: (event) => {
      if (event.type !== 'completion') {
        return
      }
      const { sessionId, turnId, outcome } = event.completion
      try {
        if (outcome === 'failure' && host.deps.store.getRecord(sessionId)?.routing) {
          void router.onFailure(sessionId, turnId)
        } else if (outcome === 'success') {
          router.onSuccess(sessionId)
        }
      } catch {
        // A throwing subscriber is dropped by the feed for good; this one must outlive any one chat.
      }
    }
  })
  return router
}

export type RegisterModelRouteResult = { ok: true } | { ok: false; reason: string }

/**
 * Records the chain a worker was launched on. A turn that failed before this ran is picked up too,
 * so a worker refused on its very first request still moves.
 */
export async function registerModelRoute(
  host: StructuredAgentSessionHost,
  sessionId: string,
  routing: AgentSessionModelRouting
): Promise<RegisterModelRouteResult> {
  if (!host.deps.store.getRecord(sessionId)) {
    return { ok: false, reason: 'unknown_session' }
  }
  await writeAgentSessionModelRouting(host.deps.store, sessionId, routing)
  void installed?.reconcile(sessionId).catch(() => undefined)
  return { ok: true }
}
