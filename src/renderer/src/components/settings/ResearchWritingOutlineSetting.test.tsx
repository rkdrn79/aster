import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '../../../../shared/constants'
import type { GlobalSettings } from '../../../../shared/global-settings-types'
import { isResearchWritingOutlineCheckOn } from '../../../../shared/research/research-writing-outline-check'
import { i18n } from '../../i18n/i18n'
import { useAppStore } from '../../store'
import { ResearchWritingOutlineSetting } from './ResearchWritingOutlineSetting'

function render(settings: GlobalSettings): string {
  return renderToStaticMarkup(
    React.createElement(ResearchWritingOutlineSetting, { settings, updateSettings: vi.fn() })
  )
}

describe('Check the outline with me before drafting', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en')
    useAppStore.setState({ settingsSearchQuery: '' })
  })

  it('is off by default and says what each side does', () => {
    const settings = getDefaultSettings('/home')
    expect(isResearchWritingOutlineCheckOn(settings)).toBe(false)
    const markup = render(settings)
    expect(markup).toContain('Check the outline with me before drafting')
    expect(markup).toContain('the Writing agent drafts right away')
    expect(markup).toMatch(/role="switch"[^>]*aria-checked="false"/)
  })

  it('shows the switch on once the setting is on, and reads only an explicit true', () => {
    const on = { ...getDefaultSettings('/home'), researchWritingOutlineCheck: true }
    expect(render(on)).toMatch(/role="switch"[^>]*aria-checked="true"/)
    expect(isResearchWritingOutlineCheckOn({ researchWritingOutlineCheck: undefined })).toBe(false)
    expect(isResearchWritingOutlineCheckOn(null)).toBe(false)
  })

  it('reads in Korean in 해요체', async () => {
    await i18n.changeLanguage('ko')
    const markup = render(getDefaultSettings('/home'))
    expect(markup).toContain('쓰기 전에 뼈대를 먼저 확인받기')
    expect(markup).toContain('바로 써요')
  })
})
