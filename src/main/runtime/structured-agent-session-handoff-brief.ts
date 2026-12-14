// The research state brief a handoff seeds the fresh session with, built by this host's bundled
// harness. A failure falls back to the code facts alone, then to no brief.

import {
  buildResearchStateBrief,
  researchStateProjectRoot,
  writeResearchStateBrief
} from '../../research-harness/research-state-brief.mjs'
import type { AgentSessionHandoffMark } from '../../shared/agent-session-handoff'

export type HandoffBrief = { markdown: string | null; kind: AgentSessionHandoffMark['brief'] }

export type HandoffBriefInput = {
  /** The chat's folder on this host; null when it cannot be resolved here. */
  directory: string | null
  /** The last request, already answered, which the brief quotes for context. */
  lastUserRequest?: string
  /** This runtime's watches; null when it cannot read them. */
  watches: readonly unknown[] | null
}

function warn(message: string, error: unknown): void {
  console.warn(`[chat-handoff] ${message}`, error instanceof Error ? error.message : error)
}

export async function buildHandoffBrief(input: HandoffBriefInput): Promise<HandoffBrief> {
  const project = await researchStateProjectRoot(input.directory).catch(() => null)
  if (!project) {
    return { markdown: null, kind: 'none' }
  }
  const options = {
    ...(input.lastUserRequest ? { lastUserRequest: input.lastUserRequest } : {}),
    watches: input.watches
  }
  for (const kind of ['full', 'code-facts'] as const) {
    try {
      const brief = await buildResearchStateBrief(project, {
        ...options,
        notes: kind === 'full'
      })
      // The saved copy is what hooks and later sessions read; a failed write still seeds.
      await writeResearchStateBrief(project, brief).catch((error: unknown) =>
        warn('could not save the state brief', error)
      )
      return { markdown: brief.markdown, kind }
    } catch (error) {
      warn(`the ${kind} state brief failed`, error)
    }
  }
  return { markdown: null, kind: 'none' }
}
