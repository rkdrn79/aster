// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import en from '@/i18n/locales/en.json'
import ko from '@/i18n/locales/ko.json'
import {
  createFixtureHosts,
  FIXTURE_NOW,
  fixtureItem,
  FixtureRpcError,
  staleDecisionError
} from './phone-inbox-fixtures'
import { phoneInboxDuration } from './phone-inbox-duration'
import { phoneInboxKindLabel } from './phone-inbox-model'
import { RESEARCH_INBOX_ITEM_KINDS } from '../../../../shared/research/research-inbox'
import { refreshPhoneInbox, usePhoneInbox } from './phone-inbox-store'
import { usePhoneInboxSheet } from './phone-inbox-sheet-store'
import { PhoneInboxScreen } from './PhoneInboxScreen'
import { PhoneInboxSheet } from './PhoneInboxSheet'
import { installPhoneInboxHostApi } from './phone-inbox-host-api'
import { proposalRecord } from './sheets/phone-inbox-sheet.test-support'

function leaves(node: object, prefix = ''): string[] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null
      ? leaves(value, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  )
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(FIXTURE_NOW)
  usePhoneInbox.setState({ reads: {}, hostNames: {} })
  usePhoneInboxSheet.setState({ open: null, pending: null })
  i18n.addResourceBundle('ko', 'translation', ko, true, true)
  await i18n.changeLanguage('ko')
})

afterEach(async () => {
  cleanup()
  vi.useRealTimers()
  installPhoneInboxHostApi(null)
  await i18n.changeLanguage('en')
})

describe('the phone inbox in Korean', () => {
  it('counts how long an item has waited in Korean units, not Latin letters', () => {
    expect(phoneInboxDuration(45 * 60_000)).toBe('45분')
    expect(phoneInboxDuration(3 * 3_600_000)).toBe('3시간')
    expect(phoneInboxDuration(72 * 3_600_000)).toBe('3일')
  })

  it('has a Korean line for every phone string, plural forms included', () => {
    const wanted = leaves({ web: en.web }).filter(
      (key) => key.startsWith('web.phoneInbox.') || key.startsWith('web.phoneHosts.')
    )
    const have = new Set(leaves({ web: ko.web }))
    expect(wanted.length).toBeGreaterThan(100)
    expect(wanted.filter((key) => !have.has(key))).toEqual([])
  })

  it('names every kind in Korean, leaving the research nouns Run, Claim and Watch in English', () => {
    const labels = Object.fromEntries(
      RESEARCH_INBOX_ITEM_KINDS.map((kind) => [kind, phoneInboxKindLabel(kind)])
    )
    expect(labels['proposal']).toBe('Run 제안')
    expect(labels['claim-mismatch']).toBe('Claim 불일치')
    expect(labels['watch-failure']).toContain('Watch')
    expect(labels['remote-run-paused']).toBe('Mac을 기다리는 Run')
    for (const label of Object.values(labels)) {
      expect(label).toMatch(/[가-힣A-Za-z]/)
    }
  })

  it('draws the list with Korean sentences and a quiet not-connected row for a down server', async () => {
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: () => ({
          items: [fixtureItem('graph-node'), fixtureItem('memory')],
          unreadable: [],
          at: ''
        })
      },
      beta: { name: 'Beta', handler: () => ({ items: [], unreadable: [], at: '' }) }
    })
    api.setOffline('beta', true)
    await refreshPhoneInbox({ api, force: true })
    render(<PhoneInboxScreen />)
    expect(screen.getAllByText('지금 결정이 필요해요').length).toBeGreaterThan(0)
    expect(screen.getByText('결정을 기다리는 항목')).toBeInTheDocument()
    expect(screen.getByText('Beta · 서버에 연결되지 않았어요')).toBeInTheDocument()
    expect(screen.getByText(/그래프 결정/)).toBeInTheDocument()
  })

  it('says "열어 본 뒤에 내용이 바뀌었어요" with a reload button when the record changed', async () => {
    const item = fixtureItem('proposal')
    const api = createFixtureHosts({
      vega: {
        name: 'VEGA',
        handler: (method) => {
          if (method === 'researchProposals.list') {
            return { proposals: [proposalRecord()], unreadable: [] }
          }
          if (method === 'researchProposals.decide') {
            throw staleDecisionError()
          }
          if (method === 'researchInbox.list') {
            return { items: [item], unreadable: [], at: '' }
          }
          throw new FixtureRpcError('method_not_found')
        }
      }
    })
    installPhoneInboxHostApi(api)
    await refreshPhoneInbox({ api, force: true })
    usePhoneInboxSheet.getState().openItem('vega', item.id)
    render(<PhoneInboxSheet />)
    fireEvent.click(await screen.findByRole('button', { name: '승인' }))
    expect(await screen.findByText('열어 본 뒤에 내용이 바뀌었어요')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '다시 불러오기' })).toBeInTheDocument()
    )
  })
})
