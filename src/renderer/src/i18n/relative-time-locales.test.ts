import { describe, expect, it } from 'vitest'
import en from './locales/en.json'
import es from './locales/es.json'
import fr from './locales/fr.json'
import ja from './locales/ja.json'
import ko from './locales/ko.json'
import pt from './locales/pt.json'
import zh from './locales/zh.json'

type RelativeTime = { research?: { relativeTime?: { justNow?: string; recently?: string } } }

const LOCALES: Record<string, RelativeTime> = { ko, es, fr, ja, pt, zh }
const englishCatalog: RelativeTime = en
const english = englishCatalog.research?.relativeTime

describe('the under-a-minute and fallback words of relative times', () => {
  it.each(Object.keys(LOCALES))('%s has its own words, not English', (locale) => {
    const words = LOCALES[locale]?.research?.relativeTime
    expect(words?.justNow).toBeTruthy()
    expect(words?.justNow).not.toBe(english?.justNow)
    expect(words?.recently).toBeTruthy()
    expect(words?.recently).not.toBe(english?.recently)
  })
})
