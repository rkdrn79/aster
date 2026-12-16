import { describe, expect, it } from 'vitest'
import { asterPanelLinkHref, isAsterPanelHref, parseAsterPanelLink } from './aster-panel-link'

describe('parseAsterPanelLink', () => {
  it('reads the kind and a decoded target', () => {
    expect(parseAsterPanelLink('aster://panel/figures?target=encoder%20overview')).toEqual({
      kind: 'figures',
      target: 'encoder overview'
    })
    expect(parseAsterPanelLink(' aster://panel/runs ')).toEqual({ kind: 'runs' })
    // The panel is named Experiments now; that name opens it as well.
    expect(parseAsterPanelLink('aster://panel/experiments')).toEqual({ kind: 'runs' })
    expect(parseAsterPanelLink('ASTER://Panel/Manuscript/?target=paper/main.tex')).toEqual({
      kind: 'manuscript',
      target: 'paper/main.tex'
    })
  })

  it('drops an empty target', () => {
    expect(parseAsterPanelLink('aster://panel/library?target=%20')).toEqual({ kind: 'library' })
  })

  it('refuses anything that is not a known panel link', () => {
    for (const href of [
      undefined,
      '',
      'https://example.com/panel/figures',
      'aster://pair?code=abc',
      'aster://panel/',
      'aster://panel/settings',
      'aster://panel/figures/extra',
      'aster://panel/%E0%A4%A',
      'javascript:alert(1)'
    ]) {
      expect(parseAsterPanelLink(href)).toBeNull()
    }
  })

  it('round-trips through the href it writes', () => {
    const href = asterPanelLinkHref({ kind: 'terminal', target: 'tab one&two' })
    expect(href).toBe('aster://panel/terminal?target=tab%20one%26two')
    expect(parseAsterPanelLink(href)).toEqual({ kind: 'terminal', target: 'tab one&two' })
    expect(isAsterPanelHref(asterPanelLinkHref({ kind: 'files' }))).toBe(true)
  })
})
