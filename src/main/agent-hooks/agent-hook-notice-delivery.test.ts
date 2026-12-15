// Why: the person reads these notices on the desktop and the phone, in their own language; the hook
// runtime only knows English, so the main process picks the title by kind.
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    getLocale: vi.fn(() => 'en-US')
  }
}))

import { UI_LANGUAGE_ENGLISH, UI_LANGUAGE_KOREAN } from '../../shared/ui-language'
import type { AgentHookNoticeBody } from '../../shared/agent-hook-notice'
import { ensureMainI18n, setMainUiLanguage, translateMain } from '../i18n/main-i18n'
import { deliverAgentHookNotice } from './agent-hook-notice-delivery'

const notice = (kind: string): AgentHookNoticeBody => ({
  kind,
  title: 'English title from the hook',
  body: 'Rule x refused `python train.py` 3 times in this session.',
  paneKey: '',
  agentSessionId: '',
  worktreeId: ''
})

async function delivered(kind: string) {
  const dispatchPluginNotification = vi.fn(
    async (_input: { pluginId: string; title: string; body?: string }) => ({ delivered: true })
  )
  deliverAgentHookNotice({ dispatchPluginNotification }, notice(kind), translateMain)
  return dispatchPluginNotification.mock.calls[0]?.[0]
}

describe('agent hook notice delivery', () => {
  afterEach(async () => {
    await setMainUiLanguage(UI_LANGUAGE_ENGLISH)
  })

  it('titles the hook runtime notice kinds in English and adds what the agent was told', async () => {
    await ensureMainI18n()
    await setMainUiLanguage(UI_LANGUAGE_ENGLISH)
    expect(await delivered('rule-escalation')).toEqual({
      pluginId: 'Aster',
      title: 'An agent keeps hitting a blocked step',
      body: 'Rule x refused `python train.py` 3 times in this session. It was told to stop retrying and ask you how to proceed.',
      // A phone push says it in fixed words; the notice's own text stays on the desktop.
      research: { kind: 'escalation', project: null, worktreeId: null }
    })
    expect(await delivered('loop-repeat')).toMatchObject({
      title: 'An agent keeps repeating the same step'
    })
    expect(await delivered('loop-guard')).toMatchObject({
      title: 'An agent keeps repeating a failing step',
      body: 'Rule x refused `python train.py` 3 times in this session.'
    })
  })

  it('shows the same notices in Korean, and an unknown kind as the hook sent it', async () => {
    await setMainUiLanguage(UI_LANGUAGE_KOREAN)
    expect(await delivered('rule-escalation')).toMatchObject({
      title: '에이전트가 막힌 단계를 계속 시도하고 있습니다'
    })
    expect((await delivered('rule-escalation'))?.body).toContain('재시도를 멈추고')
    expect(await delivered('loop-guard')).toMatchObject({
      title: '에이전트가 실패한 단계를 계속 반복하고 있습니다'
    })
    expect(await delivered('something-else')).toMatchObject({
      title: 'English title from the hook'
    })
  })
})
