// A notice from Aster's agent hook runtime (src/cli/agent-hooks) to the person, posted to the
// host's hook server, e.g. the loop guard's "an agent keeps repeating a failing step".

export const AGENT_HOOK_NOTICE_PATHNAME = '/agent-hook/notice'

export type AgentHookNoticeBody = {
  kind: string
  title: string
  body: string
  paneKey: string
  agentSessionId: string
  worktreeId: string
}

const MAX_TEXT = 600

function text(value: unknown, max = MAX_TEXT): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

/** The posted JSON, or null when it is not a notice (no kind or title). */
export function parseAgentHookNotice(value: unknown): AgentHookNoticeBody | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  const source: Record<string, unknown> = { ...value }
  const notice = {
    kind: text(source.kind, 40),
    title: text(source.title, 120),
    body: text(source.body),
    paneKey: text(source.paneKey, 200),
    agentSessionId: text(source.agentSessionId, 200),
    worktreeId: text(source.worktreeId, 200)
  }
  return notice.kind && notice.title ? notice : null
}
