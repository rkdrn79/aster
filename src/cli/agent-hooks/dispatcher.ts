import { join } from 'node:path'
import { AGENT_HOOK_HANDLERS } from './handlers'
import { createDefaultServices } from './hook-services'
import { enabledFamilies, mergeResults, neutralOutput, renderOutput } from './hook-output'
import {
  AGENT_HOOK_EVENT_FAMILIES,
  isAgentHookEvent,
  isRecord,
  readString,
  type AgentHookContext,
  type AgentHookHandler,
  type AgentHookServices,
  type HandlerResult,
  type HookInput
} from './hook-types'
import { openSession, pruneSessions, resolveStateRoot, scopeOf } from './session-store'

type Env = Readonly<Record<string, string | undefined>>

/** A handler that has not answered by then is skipped; the CLI calls get their own timeouts. */
const HANDLER_BUDGET_MS = 6000

/**
 * Handlers whose answer means the same to Codex: the others rewrite tool output or decide
 * permissions in Claude's shapes. Codex's managed hook script calls this runtime with
 * `ASTER_AGENT_HOOK_AGENT=codex` for UserPromptSubmit, PostToolUse and SessionStart.
 */
const CODEX_HANDLER_IDS: ReadonlySet<string> = new Set(['skill-references'])

export type DispatchOptions = {
  eventArg?: string
  stdin: string
  env: Env
  now?: () => number
  handlers?: readonly AgentHookHandler[]
  services?: Partial<AgentHookServices>
}

export type DispatchReport = {
  stdout: string
  event: string | undefined
  ran: string[]
  failed: string[]
  durationMs: number
}

/** Only sessions Aster launched: a pane, a structured chat or an Aster terminal. */
export function isAsterSession(env: Env): boolean {
  return Boolean(env.ORCA_PANE_KEY || env.ORCA_AGENT_SESSION_ID || env.ORCA_TERMINAL_HANDLE)
}

function withBudget<T>(work: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms)
  })
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer))
}

function parseInput(stdin: string): HookInput | null {
  try {
    const value: unknown = JSON.parse(stdin)
    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

/**
 * Runs every enabled handler for one Claude hook event and returns the merged stdout. Fails open:
 * bad input, a throwing handler or a missing cache leaves Claude's behaviour as if no hook ran.
 */
export async function dispatchAgentHook(options: DispatchOptions): Promise<DispatchReport> {
  const now = options.now ?? Date.now
  const started = now()
  const report = (stdout: string, event: string | undefined, ran: string[], failed: string[]) => ({
    stdout,
    event,
    ran,
    failed,
    durationMs: now() - started
  })
  const input = parseInput(options.stdin)
  const eventName = readString(input?.hook_event_name) ?? options.eventArg
  if (!input || !isAgentHookEvent(eventName) || !isAsterSession(options.env)) {
    return report(neutralOutput(eventName), eventName, [], [])
  }
  // Why: a Stop hook that answers while Claude is already continuing for a Stop hook loops forever.
  if (eventName === 'Stop' && input.stop_hook_active === true) {
    return report(neutralOutput(eventName), eventName, [], [])
  }
  const families = enabledFamilies(options.env)
  const codex = options.env.ASTER_AGENT_HOOK_AGENT === 'codex'
  const handlers = (options.handlers ?? AGENT_HOOK_HANDLERS).filter(
    (handler) =>
      handler.events.includes(eventName) &&
      families.has(handler.family) &&
      AGENT_HOOK_EVENT_FAMILIES[eventName].includes(handler.family) &&
      (!codex || CODEX_HANDLER_IDS.has(handler.id))
  )
  if (handlers.length === 0) {
    return report(neutralOutput(eventName), eventName, [], [])
  }
  const services = { ...createDefaultServices(options.env), ...options.services }
  const stateRoot = resolveStateRoot(options.env)
  const sessionId = readString(input.session_id) ?? 'unknown'
  const session = openSession(stateRoot, sessionId, now)
  const ran: string[] = []
  const failed: string[] = []
  let merged: HandlerResult = {}
  try {
    if (eventName === 'SessionStart' && input.source === 'startup') {
      pruneSessions(stateRoot, now())
    }
    const scopeId = readString(input.agent_id) ?? 'main'
    for (const handler of handlers) {
      const ctx: AgentHookContext = {
        event: eventName,
        env: options.env,
        families,
        now,
        sessionId,
        scopeId,
        session: session.state,
        scope: scopeOf(session.state, scopeId),
        sessionDir: session.dir,
        stateRoot,
        pending: merged,
        services
      }
      try {
        const result = await withBudget(Promise.resolve(handler.run(input, ctx)), HANDLER_BUDGET_MS)
        ran.push(handler.id)
        if (result) {
          merged = mergeResults(merged, result)
        }
      } catch {
        failed.push(handler.id)
      }
    }
    session.save()
  } finally {
    session.release()
  }
  const stdout = renderOutput(eventName, merged)
  if (options.env.ASTER_AGENT_HOOK_DEBUG === '1' && stateRoot) {
    services.appendLine(
      join(stateRoot, 'timings.tsv'),
      [new Date(started).toISOString(), eventName, now() - started, ran.join(','), failed.join(',')]
        .map(String)
        .join('\t')
    )
  }
  return report(stdout, eventName, ran, failed)
}
