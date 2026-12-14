// Results are `unknown` where callers validate them; the brief's markdown is plain text.

export const STATE_NOTE_SECTIONS: readonly [
  'goal',
  'assumptions',
  'dead-ends',
  'open-questions',
  'next-step'
]
export const DEFAULT_STATE_BRIEF_MAX_CHARS: number

export type ResearchStateBriefOptions = {
  /** A Claude or Codex session ID, or a transcript path, whose last user request the brief quotes. */
  sessionId?: string
  /** The request to quote instead of reading a transcript. */
  lastUserRequest?: string
  maxChars?: number
  /** The app's watch list (`researchRun.watchList` rows); absent says watches are unreadable. */
  watches?: readonly unknown[] | null
  openPanels?: readonly string[]
  /** False leaves the agent's notes out: the code-facts-only brief. */
  notes?: boolean
  /** False leaves the reviewed project memory out. */
  memory?: boolean
  env?: NodeJS.ProcessEnv
  now?: Date
}

export type ResearchStateBrief = {
  markdown: string
  /** The same data as structured fields. */
  json: Record<string, unknown> & { chars: number; maxChars: number; codeFactsOnly: boolean }
}

export function buildResearchStateBrief(
  projectPath: string,
  options?: ResearchStateBriefOptions
): Promise<ResearchStateBrief>

/** Writes the latest copy into the git-ignored local state folder: `path` is the Markdown's
 *  absolute path; `markdown` and `json` are project-relative. */
export function writeResearchStateBrief(
  projectPath: string,
  brief: ResearchStateBrief
): Promise<{ path: string; markdown: string; json: string }>

export function researchStateProjectRoot(
  directory: string | null | undefined
): Promise<string | null>

export type ResearchStateFingerprint = { digest: string; parts: unknown }

export function researchStateFingerprint(projectPath: string): Promise<ResearchStateFingerprint>

/** Task boundaries between two fingerprints, in words; empty when none passed. */
export function researchStateChanges(
  before: ResearchStateFingerprint | null,
  after: ResearchStateFingerprint | null
): string[]

export function readStateNotes(projectPath: string): Promise<unknown>

export function writeStateNote(
  projectPath: string,
  input: { section: string; text?: string; clear?: boolean }
): Promise<unknown>

export function lastUserRequestFromTranscript(
  session: string,
  options?: { env?: NodeJS.ProcessEnv }
): Promise<{ text: string; source: string } | null>
