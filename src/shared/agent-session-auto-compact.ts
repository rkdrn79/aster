import { z } from 'zod'

// Aster's own summary of a long chat: the agent's `/compact`, which the host sends for the person at
// a task boundary (shared/chat-handoff-policy). Its message draws as one quiet status row in place
// of the person's `/compact`, and the agent's own "Context compacted" divider follows it.

export const AGENT_SESSION_AUTO_COMPACTION_PRESENTATION = 'auto-compaction'

export type AgentSessionAutoCompactMark = {
  /** The chat's context, in percent of the model's window, when Aster asked for the summary. */
  contextPercent: number
  /** The Long chats point the person picked, in percent. */
  thresholdPercent: number
}

export const AgentSessionAutoCompactMarkSchema = z.object({
  contextPercent: z.number().int().nonnegative().max(1000),
  thresholdPercent: z.number().int().nonnegative().max(100)
})

export function readAgentSessionAutoCompactMark(
  value: unknown
): AgentSessionAutoCompactMark | null {
  const parsed = AgentSessionAutoCompactMarkSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** The most focus text a compaction carries; Claude reads it as the `/compact` argument. */
export const AGENT_SESSION_COMPACT_INSTRUCTIONS_MAX_CHARS = 4000

/** What a host-sent `/compact` carries beside its name, on the command's journal message. */
export type AgentSessionCompactRequest = {
  /** What the summary must keep, for agents whose compaction takes a focus (Claude, Pi). */
  instructions?: string
  /** Present when Aster asked on its own, for a long chat. */
  auto?: AgentSessionAutoCompactMark
}

/** The command a `/compact` message records (`AgentJournalMessageItem.command`). */
export type AgentSessionCompactCommand = { name: 'compact' } & AgentSessionCompactRequest

export function agentSessionCompactCommand(
  request: AgentSessionCompactRequest = {}
): AgentSessionCompactCommand {
  const instructions = request.instructions
    ?.trim()
    .slice(0, AGENT_SESSION_COMPACT_INSTRUCTIONS_MAX_CHARS)
  return {
    name: 'compact',
    ...(instructions ? { instructions } : {}),
    ...(request.auto ? { auto: request.auto } : {})
  }
}

/** What a `/compact` message carries beside its name, read as a row from a host of any version. */
export function readAgentSessionCompactCommand(command: unknown): AgentSessionCompactRequest {
  const fields: object = command && typeof command === 'object' ? command : {}
  const instructions: unknown = Reflect.get(fields, 'instructions')
  const auto = readAgentSessionAutoCompactMark(Reflect.get(fields, 'auto'))
  return {
    ...(typeof instructions === 'string' && instructions.trim()
      ? { instructions: instructions.slice(0, AGENT_SESSION_COMPACT_INSTRUCTIONS_MAX_CHARS) }
      : {}),
    ...(auto ? { auto } : {})
  }
}

/** What the summary must keep: the conversation's own nuance, which no record holds. One line, so
 *  Claude takes all of it as the `/compact` argument. */
export const LONG_CHAT_COMPACT_FOCUS = [
  'Aster is summarizing this long chat so the work continues in the same session.',
  "Keep, in the person's own words where you can:",
  "the person's instructions and preferences;",
  'every decision made and the reason for it;',
  'every promise or commitment you made to the person;',
  'the current task, where it stands, and the next steps;',
  'open questions;',
  'and the names of the files, Runs and claims in progress.',
  'Drop tool output and logs that can be read again; name the file or command instead.'
].join(' ')

/** The row's fallback words, shown as they are where no translation exists (the phone). */
export const AGENT_SESSION_AUTO_COMPACTION_COPY = 'The chat got long, so Aster started a summary'

/** "The chat got long, so Aster started a summary · 78%". */
export function agentSessionAutoCompactionText(
  mark: AgentSessionAutoCompactMark,
  words: string = AGENT_SESSION_AUTO_COMPACTION_COPY
): string {
  return `${words} · ${mark.contextPercent}%`
}

export type AgentSessionAutoCompactionBlock = {
  type: 'text'
  text: string
  presentation: typeof AGENT_SESSION_AUTO_COMPACTION_PRESENTATION
  autoCompaction: AgentSessionAutoCompactMark
}

/** The status row a `/compact` Aster sent on its own draws in place of a message from the person;
 *  null for every other message. */
export function agentSessionAutoCompactionRow(body: {
  role: string
  command?: { name: string }
}): { role: 'system'; blocks: [AgentSessionAutoCompactionBlock] } | null {
  const mark =
    body.role === 'user' && body.command?.name === 'compact'
      ? readAgentSessionCompactCommand(body.command).auto
      : undefined
  return mark
    ? {
        role: 'system',
        blocks: [
          {
            type: 'text',
            text: agentSessionAutoCompactionText(mark),
            presentation: AGENT_SESSION_AUTO_COMPACTION_PRESENTATION,
            autoCompaction: mark
          }
        ]
      }
    : null
}
