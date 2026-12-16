import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { i18n } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'
import {
  parseResearchInboxList,
  RESEARCH_INBOX_TITLE_KEYS,
  researchInboxItemSchema,
  type ResearchInboxItem
} from '../../../../shared/research/research-inbox'
import { fixtureItem } from './phone-inbox-fixtures'
import { phoneInboxItemTitle } from './phone-inbox-model'

// A title the host built from a phrase is said in the phone's language; any other title is the
// record's own text, and an older host's title keeps its English words.

const HANGUL = /[가-힣]/

type Case = {
  key: (typeof RESEARCH_INBOX_TITLE_KEYS)[number]
  kind: ResearchInboxItem['kind']
  params?: Record<string, string | number>
  en: string
}

const CASES: Case[] = [
  {
    key: 'watch-failure.run',
    kind: 'watch-failure',
    params: { run: 'baseline/r3' },
    en: 'A watch on baseline/r3 could not wake its agent'
  },
  {
    key: 'watch-failure.job',
    kind: 'watch-failure',
    en: 'A job watch could not wake its agent'
  },
  { key: 'watch-parked', kind: 'watch-parked', en: 'Results waiting for a closed chat' },
  {
    key: 'remote-run-paused',
    kind: 'remote-run-paused',
    params: { run: 'baseline/r3', server: 'gpu-login' },
    en: 'baseline/r3 on gpu-login: results return when your desktop reconnects'
  },
  {
    key: 'claim-unbacked',
    kind: 'claim-unbacked',
    params: { count: 3, file: 'paper/results.tex' },
    en: '3 numbers with no record in paper/results.tex'
  },
  {
    key: 'skeleton',
    kind: 'skeleton',
    params: { section: 'method' },
    en: 'Confirm the method outline'
  },
  {
    key: 'held-job',
    kind: 'held-job',
    params: { jobId: '48213' },
    en: 'Job 48213 is held behind your GPU limits'
  },
  {
    key: 'escalation.loop-guard',
    kind: 'escalation',
    en: 'An agent keeps repeating a failing step'
  },
  {
    key: 'escalation.loop-repeat',
    kind: 'escalation',
    en: 'An agent keeps repeating the same step'
  },
  {
    key: 'escalation.rule-escalation',
    kind: 'escalation',
    en: 'An agent keeps hitting a blocked step'
  }
]

/** The item as a host that sends the phrase lists it, parsed as the phone parses it. */
function titled(entry: Case, title = 'English words from the host'): ResearchInboxItem {
  return researchInboxItemSchema.parse({
    ...fixtureItem(entry.kind, { title }),
    titleKey: entry.key,
    titleParams: entry.params
  })
}

beforeEach(async () => {
  i18n.addResourceBundle('ko', 'translation', ko, true, true)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('the title of an inbox item the host built', () => {
  it('covers every phrase the contract lists', () => {
    expect(CASES.map((entry) => entry.key).toSorted()).toEqual(
      [...RESEARCH_INBOX_TITLE_KEYS].toSorted()
    )
  })

  it.each(CASES)('says $key in English', (entry) => {
    expect(phoneInboxItemTitle(titled(entry))).toBe(entry.en)
  })

  it.each(CASES)('says $key in Korean, whatever English the host sent', async (entry) => {
    await i18n.changeLanguage('ko')
    const title = phoneInboxItemTitle(titled(entry))
    expect(title).toMatch(HANGUL)
    expect(title).not.toBe(entry.en)
    expect(title).not.toContain('English words from the host')
    expect(title).not.toMatch(/습니다/)
  })

  it('keeps research nouns and the values in the Korean sentence', async () => {
    await i18n.changeLanguage('ko')
    const run = CASES.find((entry) => entry.key === 'watch-failure.run')!
    expect(phoneInboxItemTitle(titled(run))).toBe(
      'baseline/r3의 Watch가 에이전트를 깨우지 못했어요'
    )
    const unbacked = CASES.find((entry) => entry.key === 'claim-unbacked')!
    expect(phoneInboxItemTitle(titled(unbacked))).toBe('paper/results.tex에 기록 없는 숫자 3개')
  })

  it('says one number in the singular', () => {
    const unbacked = CASES.find((entry) => entry.key === 'claim-unbacked')!
    const one = { ...unbacked, params: { count: 1, file: 'a.tex' } }
    expect(phoneInboxItemTitle(titled(one))).toBe('1 number with no record in a.tex')
  })

  it("shows the host's own words when the values did not arrive", async () => {
    await i18n.changeLanguage('ko')
    const run = CASES.find((entry) => entry.key === 'remote-run-paused')!
    expect(phoneInboxItemTitle(titled({ ...run, params: { run: 'a/b' } }, 'From the host'))).toBe(
      'From the host'
    )
  })
})

describe('the title of any other item', () => {
  it("is the record's own text, in any language", async () => {
    await i18n.changeLanguage('ko')
    const item = fixtureItem('proposal', { title: 'Sweep the learning rate' })
    expect(phoneInboxItemTitle(item)).toBe('Sweep the learning rate')
  })

  it("is the host's English from an older host, which sends no phrase", async () => {
    await i18n.changeLanguage('ko')
    const older = fixtureItem('watch-parked', { title: 'Results waiting for a closed chat' })
    expect(older.titleKey).toBeUndefined()
    expect(phoneInboxItemTitle(older)).toBe('Results waiting for a closed chat')
  })

  it('reads a phrase from a newer host as no phrase, and keeps the item', () => {
    const answer = parseResearchInboxList({
      items: [
        {
          ...fixtureItem('skeleton', { title: 'Confirm the intro outline' }),
          titleKey: 'from-the-future'
        }
      ],
      unreadable: [],
      at: ''
    })
    expect(answer.skipped).toBe(0)
    expect(answer.items).toHaveLength(1)
    expect(phoneInboxItemTitle(answer.items[0])).toBe('Confirm the intro outline')
  })
})
