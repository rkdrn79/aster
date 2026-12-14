import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CLAUDE_TOKEN_SAVING } from '../../../../shared/claude-token-saving'
import { getDefaultSettings } from '../../../../shared/constants'
import type { GlobalSettings } from '../../../../shared/global-settings-types'
import { MODEL_WORK_CATEGORIES } from '../../../../shared/model-work-categories'
import { i18n } from '../../i18n/i18n'
import { useAppStore } from '../../store'
import { ModelByWorkSettings, subagentModelFromChains } from './ModelByWorkSettings'

function render(settings: GlobalSettings): string {
  return renderToStaticMarkup(
    React.createElement(ModelByWorkSettings, { settings, updateSettings: vi.fn() })
  )
}

describe('Model by work settings', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    useAppStore.setState({ settingsSearchQuery: '', activeWorktreeId: null })
  })
  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('lists every kind of work with the default Claude and Codex chain', () => {
    const markup = render(getDefaultSettings('/home'))
    for (const category of MODEL_WORK_CATEGORIES) {
      expect(markup).toContain(`data-model-by-work-row="${category}"`)
    }
    expect(markup).toContain('fable (high) › opus')
    expect(markup).toContain('gpt-5.6-sol (high) › gpt-5.6-terra')
    // Nothing of the person's yet, so no row offers "Use defaults".
    expect(markup).not.toContain('Use defaults')
  })

  it('marks a row the person changed and offers to put it back', () => {
    const markup = render({
      ...getDefaultSettings('/home'),
      researchModelChains: { writing: { claude: [{ model: 'sonnet' }] } }
    })
    expect(markup.match(/Use defaults/g)).toHaveLength(1)
    expect(markup).toContain('title="sonnet"')
  })

  it('keeps the subagent switch off until the person turns it on, and says what it costs', () => {
    const off = render(getDefaultSettings('/home'))
    expect(off).toContain('Claude Code subagents follow Analysis')
    expect(off).toContain('at a higher cost for each question')
    expect(off).toMatch(/role="switch"[^>]*aria-checked="false"/)
    const on = render({
      ...getDefaultSettings('/home'),
      claudeTokenSaving: { ...DEFAULT_CLAUDE_TOKEN_SAVING, subagentModelByWork: 'opus' }
    })
    expect(on).toMatch(/role="switch"[^>]*aria-checked="true"/)
  })

  it('follows the first Claude model of the Analysis row for the subagents', () => {
    expect(subagentModelFromChains(undefined)).toBe('opus')
    expect(subagentModelFromChains({ analysis: { claude: [{ model: 'haiku' }] } })).toBe('haiku')
  })

  it('reads in Korean', async () => {
    await i18n.changeLanguage('ko')
    const markup = render(getDefaultSettings('/home'))
    expect(markup).toContain('작업별 모델')
    expect(markup).toContain('서브에이전트')
    expect(markup).toContain('실험 설계')
  })
})
