// The Claude hook events and handler families of Aster's agent hook runtime (src/cli/agent-hooks),
// shared with the installer and the shell wrapper (src/main/claude/agent-hook-runtime-*).
import { CLAUDE_AGENT_HOOK_FAMILIES, type ClaudeAgentHookFamily } from './claude-token-saving'

export const AGENT_HOOK_EVENTS = [
  'SessionStart',
  'PreCompact',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'UserPromptSubmit',
  'Stop'
] as const

export type AgentHookEvent = (typeof AGENT_HOOK_EVENTS)[number]

/** One Token saving switch per family; `ASTER_AGENT_HOOKS` lists the ones that are on. */
export const AGENT_HOOK_FAMILIES = CLAUDE_AGENT_HOOK_FAMILIES

export type AgentHookFamily = ClaudeAgentHookFamily

/** Which families act on an event; the shell wrapper skips Node when none of them is on. */
export const AGENT_HOOK_EVENT_FAMILIES: Readonly<
  Record<AgentHookEvent, readonly AgentHookFamily[]>
> = {
  SessionStart: ['compaction', 'reread', 'hints'],
  PreCompact: ['compaction'],
  PreToolUse: ['reread', 'hints', 'rules'],
  // `rules` here only remembers launches and registered Runs for the Stop rule; it answers nothing.
  PostToolUse: ['trim', 'reread', 'loop', 'hints', 'rules'],
  PostToolUseFailure: ['loop', 'hints'],
  // `loop` here only clears the repeat history when the person speaks.
  UserPromptSubmit: ['compaction', 'hints', 'loop'],
  Stop: ['rules']
}
