// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import en from '@/i18n/locales/en.json'
import ko from '@/i18n/locales/ko.json'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import { ResearchRunList, type ResearchRunComparison } from './ResearchRunList'

vi.mock('./ResearchRunInspector', () => ({
  RunInspector: () => null,
  attachedFileNote: () => ''
}))
vi.mock('./research-run-hosts', () => ({ useResearchRunHosts: () => () => null }))

function flatten(tree: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  if (tree && typeof tree === 'object') {
    for (const [key, value] of Object.entries(tree)) {
      const path = prefix ? `${prefix}.${key}` : key
      if (typeof value === 'string') {
        out[path] = value
      } else {
        Object.assign(out, flatten(value, path))
      }
    }
  }
  return out
}

function run(
  id: string,
  name: string,
  execution: ResearchRunRecord['execution']
): ResearchRunRecord {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the list reads only these fields of a record.
  return {
    id,
    name,
    execution,
    sourcePath: `.aster/runs/${id}`,
    createdAt: '2026-12-15T01:00:00.000Z',
    reportedBy: 'user'
  } as unknown as ResearchRunRecord
}

const COMPARISON: ResearchRunComparison = {
  checkedIds: [],
  lockedId: null,
  full: false,
  onToggle: () => {}
}

function renderList(selectedRunId: string | null): void {
  render(
    <ResearchRunList
      runs={[run('a', 'Base', 'succeeded'), run('b', 'Cand', 'failed')]}
      selectedRunId={selectedRunId}
      comparison={COMPARISON}
      markAttached={false}
      onDetach={() => {}}
      liveStatuses={new Map()}
      watches={new Map()}
      findingsByRun={new Map()}
      summaries={new Map()}
    />
  )
}

beforeEach(async () => {
  i18n.addResourceBundle('ko', 'translation', ko, true, true)
  await i18n.changeLanguage('ko')
})

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

describe('Runs panel in Korean', () => {
  it('says "select a run" in Korean below the list, with the list chrome Korean too', () => {
    renderList(null)
    expect(screen.getByText('Run을 선택하세요')).toBeTruthy()
    expect(screen.queryByText('Select a run')).toBeNull()
    expect(screen.getByPlaceholderText('Run 검색')).toBeTruthy()
    // Run and Runs stay English as nav nouns, the status words are Korean.
    expect(screen.getByText('성공')).toBeTruthy()
    expect(screen.getByText('실패')).toBeTruthy()
    expect(screen.queryByText('Succeeded')).toBeNull()
    expect(screen.queryByText('Failed')).toBeNull()
    expect(screen.getByLabelText('Base 비교')).toBeTruthy()
  })

  it('has a Korean string for every Runs and Experiment panel key the English catalog has', () => {
    const area =
      /^research\.(runs|runStatus|runHost|runInspector|notebook|experimentPage|experimentWorkspace)\./
    const english = flatten(en)
    const korean = flatten(ko)
    const keys = Object.keys(english).filter((key) => area.test(key))
    expect(keys.length).toBeGreaterThan(300)
    expect(keys.filter((key) => !(key in korean))).toEqual([])
  })
})

describe('Runs panel in English', () => {
  it('still reads as before', async () => {
    await i18n.changeLanguage('en')
    renderList(null)
    expect(screen.getByText('Select a run')).toBeTruthy()
    expect(screen.getByPlaceholderText('Search runs')).toBeTruthy()
    expect(screen.getByText('Succeeded')).toBeTruthy()
  })
})
