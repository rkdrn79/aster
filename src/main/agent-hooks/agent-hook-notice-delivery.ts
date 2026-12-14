import type { AgentHookNoticeBody } from '../../shared/agent-hook-notice'
import { translateMain } from '../i18n/main-i18n'
import { agentHookServer } from './server'

type NoticeRuntime = {
  dispatchPluginNotification(input: {
    pluginId: string
    title: string
    body?: string
  }): Promise<{ delivered: boolean }>
}

/**
 * The person's-language title (and a closing line saying what the agent was told) for the notice
 * kinds the hook runtime raises. The body keeps the hook's own facts: rule, command and count.
 */
function localizedNotice(notice: AgentHookNoticeBody): { title: string; body: string } {
  switch (notice.kind) {
    case 'loop-guard':
      return {
        title: translateMain(
          'agentHooks.notice.loopGuardTitle',
          'An agent keeps repeating a failing step'
        ),
        body: notice.body
      }
    case 'loop-repeat':
      return {
        title: translateMain(
          'agentHooks.notice.loopRepeatTitle',
          'An agent keeps repeating the same step'
        ),
        body: `${notice.body} ${translateMain('agentHooks.notice.loopRepeatHint', 'It was told to change course.')}`
      }
    case 'rule-escalation':
      return {
        title: translateMain(
          'agentHooks.notice.ruleEscalationTitle',
          'An agent keeps hitting a blocked step'
        ),
        body: `${notice.body} ${translateMain('agentHooks.notice.ruleEscalationHint', 'It was told to stop retrying and ask you how to proceed.')}`
      }
    default:
      return { title: notice.title, body: notice.body }
  }
}

/** Desktop banner plus paired phones, through the same lane research watch notifications use. */
export function deliverAgentHookNotice(
  runtime: NoticeRuntime | null,
  notice: AgentHookNoticeBody
): void {
  if (!runtime) {
    return
  }
  const { title, body } = localizedNotice(notice)
  void runtime
    .dispatchPluginNotification({ pluginId: 'Aster', title, body })
    .catch((error: unknown) => console.warn('[agent-hooks] notice failed', error))
}

/** Loop-guard notices from Claude sessions on this host; see src/cli/agent-hooks. */
export function installAgentHookNoticeDelivery(getRuntime: () => NoticeRuntime | null): void {
  agentHookServer.setAgentHookNoticeListener((notice) =>
    deliverAgentHookNotice(getRuntime(), notice)
  )
}
