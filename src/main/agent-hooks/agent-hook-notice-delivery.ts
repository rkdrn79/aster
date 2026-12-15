import { createHash } from 'node:crypto'
import type { AgentHookNoticeBody } from '../../shared/agent-hook-notice'
import type { ResearchNoticeTag } from '../../shared/research/research-inbox'
import { dispatchResearchAttention } from '../research/attention/research-attention-signals'
import { agentHookServer } from './server'

// Why no main-i18n import: orcad installs this too (its bundle must never reach Electron), so the
// desktop passes `translateMain` in and a server keeps the English text.

type NoticeRuntime = {
  dispatchPluginNotification(input: {
    pluginId: string
    title: string
    body?: string
    research?: ResearchNoticeTag
  }): Promise<{ delivered: boolean }>
}

/** The hook runtime's kinds that ask the person to step in: they become inbox escalations. */
const ESCALATING_KINDS = new Set(['loop-guard', 'loop-repeat', 'rule-escalation'])

/** `translateMain` on the desktop; a server without a UI language keeps the English fallback. */
export type AgentHookNoticeTranslate = (key: string, fallback: string) => string

const keepEnglish: AgentHookNoticeTranslate = (_key, fallback) => fallback

/**
 * The person's-language title (and a closing line saying what the agent was told) for the notice
 * kinds the hook runtime raises. The body keeps the hook's own facts: rule, command and count.
 */
function localizedNotice(
  notice: AgentHookNoticeBody,
  translate: AgentHookNoticeTranslate
): { title: string; body: string } {
  switch (notice.kind) {
    case 'loop-guard':
      return {
        title: translate(
          'agentHooks.notice.loopGuardTitle',
          'An agent keeps repeating a failing step'
        ),
        body: notice.body
      }
    case 'loop-repeat':
      return {
        title: translate(
          'agentHooks.notice.loopRepeatTitle',
          'An agent keeps repeating the same step'
        ),
        body: `${notice.body} ${translate('agentHooks.notice.loopRepeatHint', 'It was told to change course.')}`
      }
    case 'rule-escalation':
      return {
        title: translate(
          'agentHooks.notice.ruleEscalationTitle',
          'An agent keeps hitting a blocked step'
        ),
        body: `${notice.body} ${translate('agentHooks.notice.ruleEscalationHint', 'It was told to stop retrying and ask you how to proceed.')}`
      }
    default:
      return { title: notice.title, body: notice.body }
  }
}

/**
 * One escalation per chat and kind in the host's inbox: a repeat updates it, never adds another.
 * Raised as a signal (research-attention-signals.ts), which stores it until the person dismisses it.
 */
function raiseEscalation(notice: AgentHookNoticeBody, title: string): void {
  if (!ESCALATING_KINDS.has(notice.kind) || !notice.worktreeId) {
    return
  }
  const id = createHash('sha256')
    .update(`${notice.kind}\0${notice.agentSessionId}\0${notice.paneKey}\0${notice.worktreeId}`)
    .digest('hex')
    .slice(0, 24)
  dispatchResearchAttention({
    kind: 'escalation',
    project: null,
    worktreeId: notice.worktreeId,
    ref: {
      notice: `n-${id}`,
      rule: notice.kind,
      paneKey: notice.paneKey || null,
      agentSessionId: notice.agentSessionId || null
    },
    title,
    urgency: 'high'
  })
}

/** Desktop banner plus paired phones, through the same lane research watch notifications use. */
export function deliverAgentHookNotice(
  runtime: NoticeRuntime | null,
  notice: AgentHookNoticeBody,
  translate: AgentHookNoticeTranslate = keepEnglish
): void {
  const { title, body } = localizedNotice(notice, translate)
  raiseEscalation(notice, localizedNotice(notice, keepEnglish).title)
  if (!runtime) {
    return
  }
  const research: ResearchNoticeTag | undefined = ESCALATING_KINDS.has(notice.kind)
    ? { kind: 'escalation', project: null, worktreeId: notice.worktreeId || null }
    : undefined
  void runtime
    .dispatchPluginNotification({
      pluginId: 'Aster',
      title,
      body,
      ...(research ? { research } : {})
    })
    .catch((error: unknown) => console.warn('[agent-hooks] notice failed', error))
}

/**
 * Loop-guard and escalation notices from agent sessions on this host (see src/cli/agent-hooks).
 * Both the desktop and orcad install it: each host's agents post to that host's hook server.
 */
export function installAgentHookNoticeDelivery(
  getRuntime: () => NoticeRuntime | null,
  translate: AgentHookNoticeTranslate = keepEnglish
): void {
  agentHookServer.setAgentHookNoticeListener((notice) =>
    deliverAgentHookNotice(getRuntime(), notice, translate)
  )
}
