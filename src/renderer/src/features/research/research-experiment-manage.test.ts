import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  emptyResearchDocument,
  type ExperimentRecord,
  type ResearchDocument
} from '../../../../shared/research/research-records'

/** A typed null for the hoisted state below. */
function nothing<T>(): T | null {
  return null
}

const fake = vi.hoisted(() => ({
  document: nothing<ResearchDocument>(),
  update: vi.fn(),
  toast: vi.fn<(message: string, options: { action: { onClick: () => void } }) => void>(),
  select: vi.fn(),
  canOpenWindows: true,
  openWindow: vi.fn()
}))

vi.mock('sonner', () => ({ toast: fake.toast }))
vi.mock('./research-records-store', () => ({
  useResearchRecords: {
    getState: () => ({
      get document() {
        return fake.document
      },
      update: fake.update
    })
  }
}))
vi.mock('./research-experiment-select', () => ({
  selectResearchExperimentRecord: fake.select
}))
vi.mock('./research-page-window-open', () => ({
  canOpenResearchPageWindows: () => fake.canOpenWindows
}))

import {
  findResearchExperimentRecord,
  openResearchExperimentInNewWindow,
  renameResearchExperiment,
  toggleArchiveResearchExperiment
} from './research-experiment-manage'

function record(id: string, overrides: Partial<ExperimentRecord> = {}): ExperimentRecord {
  return {
    id,
    name: id,
    projectId: null,
    workspaceId: 'wt-a',
    workspacePath: '/work/a',
    hostId: 'local',
    archived: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides
  }
}

/** The store as the real one behaves: `update` runs the change on the current document. */
function useDocument(document: ResearchDocument): void {
  fake.document = document
  fake.update.mockImplementation(
    async (change: (current: ResearchDocument) => ResearchDocument) => {
      fake.document = change(fake.document ?? emptyResearchDocument())
    }
  )
}

beforeEach(() => {
  fake.update.mockReset()
  fake.toast.mockReset()
  fake.select.mockReset().mockResolvedValue(undefined)
  fake.openWindow.mockReset()
  fake.canOpenWindows = true
  vi.stubGlobal('window', { api: { researchWindow: { openWindow: fake.openWindow } } })
})

describe('archiving an Experiment', () => {
  it('archives it, drops it as the selection, and offers to take it back', async () => {
    useDocument({
      ...emptyResearchDocument(),
      experiments: [record('e1'), record('e2')],
      selectedExperimentId: 'e1',
      selectedRunId: 'r1',
      selectedExperimentByWorkspace: { '["local","wt-a"]': 'e1' }
    })
    expect(await toggleArchiveResearchExperiment({ id: 'e1', name: 'e1', archived: false })).toBe(
      true
    )
    expect(fake.document?.experiments.map((entry) => [entry.id, entry.archived])).toEqual([
      ['e1', true],
      ['e2', false]
    ])
    expect(fake.document).toMatchObject({
      selectedExperimentId: null,
      selectedRunId: null,
      selectedExperimentByWorkspace: {}
    })
    expect(fake.toast).toHaveBeenCalledWith(
      'Archived e1',
      expect.objectContaining({ action: expect.anything() })
    )
  })

  it('takes the archive back through the toast, selecting the Experiment again', async () => {
    useDocument({
      ...emptyResearchDocument(),
      experiments: [record('e1')],
      selectedExperimentId: 'e1'
    })
    await toggleArchiveResearchExperiment({ id: 'e1', name: 'e1', archived: false })
    fake.toast.mock.calls[0][1].action.onClick()
    await vi.waitFor(() => expect(fake.select).toHaveBeenCalledWith('e1'))
    expect(fake.document?.experiments[0].archived).toBe(false)
  })

  it('restores an archived Experiment without a toast', async () => {
    useDocument({ ...emptyResearchDocument(), experiments: [record('e1', { archived: true })] })
    await toggleArchiveResearchExperiment({ id: 'e1', name: 'e1', archived: true })
    expect(fake.document?.experiments[0].archived).toBe(false)
    expect(fake.toast).not.toHaveBeenCalled()
  })

  it('reports a save that failed and shows no toast for it', async () => {
    useDocument({ ...emptyResearchDocument(), experiments: [record('e1')] })
    fake.update.mockRejectedValueOnce(new Error('disk full'))
    expect(await toggleArchiveResearchExperiment({ id: 'e1', name: 'e1', archived: false })).toBe(
      false
    )
    expect(fake.toast).not.toHaveBeenCalled()
  })
})

describe('renaming an Experiment', () => {
  it('saves the trimmed name and stamps the change', async () => {
    useDocument({ ...emptyResearchDocument(), experiments: [record('e1')] })
    expect(await renameResearchExperiment('e1', '  new name  ')).toBe(true)
    expect(fake.document?.experiments[0]).toMatchObject({ name: 'new name' })
    expect(fake.document?.experiments[0].updatedAt).not.toBe('2026-12-01T00:00:00.000Z')
  })

  it('saves nothing for an empty, unchanged or unknown name', async () => {
    useDocument({ ...emptyResearchDocument(), experiments: [record('e1')] })
    expect(await renameResearchExperiment('e1', '   ')).toBe(false)
    expect(await renameResearchExperiment('e1', 'e1')).toBe(false)
    expect(await renameResearchExperiment('gone', 'x')).toBe(false)
    expect(fake.update).not.toHaveBeenCalled()
  })
})

describe('opening an Experiment in its own window', () => {
  it('selects it, then opens the Experiments page of its workspace and host', async () => {
    await openResearchExperimentInNewWindow({ id: 'e1', workspaceId: 'wt-b', hostId: 'ssh:gpu' })
    expect(fake.select).toHaveBeenCalledWith('e1')
    expect(fake.openWindow).toHaveBeenCalledWith(
      { page: 'research-experiments', workspaceId: 'wt-b', hostId: 'ssh:gpu' },
      {}
    )
    expect(fake.select.mock.invocationCallOrder[0]).toBeLessThan(
      fake.openWindow.mock.invocationCallOrder[0]
    )
  })

  it('does nothing where windows cannot be opened', async () => {
    fake.canOpenWindows = false
    await openResearchExperimentInNewWindow({ id: 'e1', workspaceId: 'wt-b', hostId: 'local' })
    expect(fake.openWindow).not.toHaveBeenCalled()
    expect(fake.select).not.toHaveBeenCalled()
  })
})

describe('finding an Experiment record', () => {
  it('reads it from the records the store holds', () => {
    useDocument({ ...emptyResearchDocument(), experiments: [record('e1')] })
    expect(findResearchExperimentRecord('e1')?.id).toBe('e1')
    expect(findResearchExperimentRecord('nope')).toBeUndefined()
  })
})
