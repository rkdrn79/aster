import { describe, expect, it } from 'vitest'
import { figureExcalidrawLang } from './research-figure-editor-config'

describe('figureExcalidrawLang', () => {
  it('follows the app language, and falls back to English', () => {
    expect(figureExcalidrawLang('ko')).toBe('ko-KR')
    expect(figureExcalidrawLang('ja')).toBe('ja-JP')
    expect(figureExcalidrawLang('zh')).toBe('zh-CN')
    expect(figureExcalidrawLang('zh-TW')).toBe('zh-TW')
    expect(figureExcalidrawLang('fr')).toBe('fr-FR')
    expect(figureExcalidrawLang('es-ES')).toBe('es-ES')
    expect(figureExcalidrawLang('pt')).toBe('pt-BR')
    expect(figureExcalidrawLang('pt-PT')).toBe('pt-PT')
    expect(figureExcalidrawLang('en')).toBe('en')
    expect(figureExcalidrawLang('pseudo')).toBe('en')
  })
})
