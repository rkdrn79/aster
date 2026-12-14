// Which Aster skills each agent's skill folder gets, and how a page prompt calls one explicitly.
// Read by the installer (src/main/skills/aster-skill-delivery*), Settings and the page prompts;
// the generator and the listing-budget lint mirror the same lists (config/scripts).

/**
 * Orca's leftover app skills. Off by default: every installed skill puts its description in each
 * agent's skill listing on every turn, and research chats rarely need these.
 */
export const ASTER_OPTIONAL_SKILLS = [
  'aster-jira',
  'aster-jira-tickets',
  'aster-linear',
  'aster-linear-tickets',
  'aster-emulator',
  'aster-emulator-android'
] as const

export type AsterOptionalSkill = (typeof ASTER_OPTIONAL_SKILLS)[number]

export type AsterSkillGlobalSettings = {
  /** Optional skills the person switched on in Settings; absent or empty means none. */
  optionalAsterSkills?: AsterOptionalSkill[]
}

export function isAsterOptionalSkill(value: unknown): value is AsterOptionalSkill {
  return ASTER_OPTIONAL_SKILLS.some((name) => name === value)
}

/** Known names only, each once, in catalog order. */
export function normalizeOptionalAsterSkills(value: unknown): AsterOptionalSkill[] {
  if (!Array.isArray(value)) {
    return []
  }
  const chosen = new Set(value.filter(isAsterOptionalSkill))
  return ASTER_OPTIONAL_SKILLS.filter((name) => chosen.has(name))
}

/** The skill-folder name Aster owns: `aster-` and a lower-case kebab name. */
export const ASTER_SKILL_NAME = /^aster-[a-z0-9]+(?:-[a-z0-9]+)*$/

const CLAUDE_SKILL_AGENTS = new Set(['claude', 'claude-agent-teams'])

/**
 * The explicit call that loads `skill` when it starts a message: `/name` for Claude Code, `$name`
 * for Codex, `/skill:name` for Pi, a sentence for Gemini (its model activates skills itself).
 * Null for agents that read no Aster skill folder.
 */
export function asterSkillInvocation(agent: string, skill: string): string | null {
  if (!ASTER_SKILL_NAME.test(skill)) {
    return null
  }
  if (CLAUDE_SKILL_AGENTS.has(agent)) {
    return `/${skill}`
  }
  if (agent === 'codex') {
    return `$${skill}`
  }
  if (agent === 'pi' || agent === 'omp') {
    return `/skill:${skill}`
  }
  if (agent === 'gemini') {
    return `Activate the ${skill} skill.`
  }
  return null
}

/**
 * `prompt` with the job's skill called first, so the skill loads before the agent reads the rest.
 * A prompt that already starts with that call is returned as it is.
 */
export function withAsterSkillInvocation(
  prompt: string,
  agent: string,
  skill: string | null | undefined
): string {
  const call = skill ? asterSkillInvocation(agent, skill) : null
  const text = prompt.trimStart()
  if (!call || text.startsWith(call)) {
    return prompt
  }
  // Why one line for the slash forms: the CLI reads the rest of the message as the skill's input.
  return call.endsWith('.') ? `${call}\n\n${text}` : `${call} ${text}`
}
