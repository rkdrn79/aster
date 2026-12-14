import { z } from 'zod'

// Handing a long chat off: the same chat continues in a fresh provider session, seeded with the
// project's state brief. Its divider is a context boundary the transcript does not cut at.

export const AGENT_SESSION_HANDED_OFF_PRESENTATION = 'handed-off'

/** What seeded the fresh session: the whole brief, its code facts only (the brief failed with the
 *  agent's notes), or no research brief at all (no research project, or it could not be read). */
export const AGENT_SESSION_HANDOFF_BRIEFS = ['full', 'code-facts', 'none'] as const
export const AGENT_SESSION_HANDOFF_TRIGGERS = ['policy', 'request'] as const

export type AgentSessionHandoffMark = {
  /** Context tokens the old session held; null when no reading existed. */
  beforeTokens: number | null
  /** The seed message's size, estimated at four characters a token. */
  seedTokens: number
  brief: (typeof AGENT_SESSION_HANDOFF_BRIEFS)[number]
  trigger: (typeof AGENT_SESSION_HANDOFF_TRIGGERS)[number]
}

/** The mark as a journal row keeps it: open strings, so a kind a newer host writes never reads as a
 *  damaged row here. */
export const AgentSessionHandoffRowSchema = z.object({
  beforeTokens: z.number().int().nonnegative().nullable(),
  seedTokens: z.number().int().nonnegative(),
  brief: z.string().min(1).max(64),
  trigger: z.string().min(1).max(64)
})
export type AgentSessionHandoffRow = z.infer<typeof AgentSessionHandoffRowSchema>

export function readAgentSessionHandoffRow(value: unknown): AgentSessionHandoffRow | null {
  const parsed = AgentSessionHandoffRowSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** `request`: the person's words to carry over verbatim; the host reads the chat's last
 *  unanswered request when absent. */
export const AgentSessionHandOffParamsSchema = z
  .object({
    sessionId: z.string().min(1).max(4096),
    request: z.string().min(1).max(64_000).optional()
  })
  .strict()
export type AgentSessionHandOffParams = z.infer<typeof AgentSessionHandOffParamsSchema>

export const AGENT_SESSION_HANDOFF_REFUSALS = [
  // Work is in flight (a turn, a subagent, a background task), or a clear is already running.
  'busy',
  // The chat refused the clear or the seed for a reason its host words in `detail`.
  'refused',
  'not-found'
] as const
export type AgentSessionHandoffRefusal = (typeof AGENT_SESSION_HANDOFF_REFUSALS)[number]

export type AgentSessionHandOffResult =
  | { handedOff: true; mark: AgentSessionHandoffMark; seedClientMessageId: string | null }
  | { handedOff: false; reason: AgentSessionHandoffRefusal; detail?: string }

export function estimateAgentSessionSeedTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

/** `162k`, `2.4k`, `980`: the handoff row's sizes. */
export function formatAgentSessionHandoffTokens(tokens: number): string {
  if (tokens >= 100_000) {
    return `${Math.round(tokens / 1000)}k`
  }
  if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1).replace(/\.0$/u, '')}k`
  }
  return String(tokens)
}
