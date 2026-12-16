// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import { emptyResearchDocument } from '../../../../shared/research/research-records'
import { ResearchExperimentPageMenu } from './ResearchExperimentPageTabs'
import { testExperiment } from './chat-cards/research-chat-card.test-support'
import { useResearchRecords } from './research-records-store'

// In a column too narrow for the Experiment picker, the page menu lists the Experiments too, so one
// control holds both and nothing clips.

const mocks = vi.hoisted(() => ({ select: vi.fn(async (_id: string) => undefined) }))
vi.mock('@/store', () => ({
  useAppStore: (selector: (state: unknown) => unknown) => selector({})
}))
vi.mock('./research-workspace-context', () => ({
  selectResearchWorkspaceContext: () => ({ hostId: 'local', workspaceId: 'wt-1' })
}))
vi.mock('./research-experiment-select', () => ({ selectResearchExperimentRecord: mocks.select }))
vi.mock('@/hooks/useShortcutLabel', () => ({
  useShortcutKeyDetails: () => ({ keys: [], doubleTap: false })
}))

function experiment(id: string, name: string, updatedAt: string, archived = false) {
  return testExperiment({ id, name, updatedAt, archived })
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  mocks.select.mockClear()
  useResearchRecords.setState({
    document: {
      ...emptyResearchDocument(),
      experiments: [
        experiment('e1', 'Seed sweep', '2026-12-01T00:00:00Z'),
        experiment('e2', 'Denoiser baseline', '2026-12-10T00:00:00Z'),
        experiment('e3', 'Old idea', '2026-12-12T00:00:00Z', true)
      ]
    }
  })
})
afterEach(cleanup)

describe('the Experiment page menu in a hub panel', () => {
  it('lists only the pages on its own', async () => {
    render(<ResearchExperimentPageMenu page="notebook" onPageChange={() => undefined} />)
    await userEvent.click(screen.getByRole('button', { name: /Experiment page: Notebook/ }))
    expect(await screen.findByRole('menuitemradio', { name: 'Runs' })).toBeInTheDocument()
    expect(screen.queryByText('Show in this panel')).toBeNull()
  })

  it('also lists the Experiments, newest first and not archived, when the column is narrow', async () => {
    render(
      <ResearchExperimentPageMenu
        page="runs"
        onPageChange={() => undefined}
        switchExperiment={{ selectedId: 'e2' }}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /Experiment page: Runs/ }))
    expect(await screen.findByText('Show in this panel')).toBeInTheDocument()
    const rows = screen.getAllByRole('menuitem').map((row) => row.textContent)
    expect(rows).toEqual(['Denoiser baseline', 'Seed sweep'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Seed sweep' }))
    expect(mocks.select).toHaveBeenCalledWith('e1')
  })
})
