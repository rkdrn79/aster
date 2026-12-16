import { describe, expect, it } from 'vitest'
import {
  emptyResearchDocument,
  type ExperimentRecord,
  type ResearchDocument,
  type ResearchRunRecord
} from '../../../../shared/research/research-records'
import {
  demoteResearchRecordFiles,
  nativeChatResearchMentions
} from './native-chat-research-mentions'

const now = '2026-12-16T00:00:00.000Z'
const experiment = (
  id: string,
  name: string,
  slug: string,
  archived = false
): ExperimentRecord => ({
  id,
  name,
  projectId: null,
  workspaceId: 'ws-1',
  workspacePath: '/p/denoisers',
  hostId: 'local',
  catalogSlug: slug,
  archived,
  createdAt: now,
  updatedAt: now
})
const run = (
  id: string,
  experimentId: string,
  name: string,
  folder: string
): ResearchRunRecord => ({
  id,
  experimentId,
  name,
  hostId: 'local',
  workspaceId: 'ws-1',
  workspacePath: '/p/denoisers',
  sourcePath: `/p/denoisers/${folder}/metrics.jsonl`,
  format: 'jsonl',
  logPath: null,
  configPath: null,
  execution: 'succeeded',
  reportedBy: 'manifest',
  observedAt: null,
  createdAt: now
})

const E1 = '00000000-0000-4000-8000-000000000001'
const E2 = '00000000-0000-4000-8000-000000000002'
const document: ResearchDocument = {
  ...emptyResearchDocument(),
  experiments: [
    experiment(E1, 'Denoiser baseline', 'denoiser-baseline'),
    experiment(E2, 'Old sweep', 'old-sweep', true)
  ],
  runs: [
    run(
      '00000000-0000-4000-8000-000000000011',
      E1,
      'Base',
      '.aster/experiments/denoiser-baseline/runs/base'
    ),
    run(
      '00000000-0000-4000-8000-000000000012',
      E1,
      'Cand',
      '.aster/experiments/denoiser-baseline/runs/cand'
    ),
    run(
      '00000000-0000-4000-8000-000000000013',
      E2,
      'Archived run',
      '.aster/experiments/old-sweep/runs/x'
    )
  ]
}

describe('nativeChatResearchMentions', () => {
  it('offers the project Experiments and their Runs as folders the agent reads, newest Run first', () => {
    expect(nativeChatResearchMentions(document, 'ws-1', '')).toEqual([
      {
        path: '.aster/experiments/denoiser-baseline/',
        label: 'Denoiser baseline',
        kind: 'experiment'
      },
      {
        path: '.aster/experiments/denoiser-baseline/runs/cand/',
        label: 'Cand',
        kind: 'run',
        parent: 'Denoiser baseline'
      },
      {
        path: '.aster/experiments/denoiser-baseline/runs/base/',
        label: 'Base',
        kind: 'run',
        parent: 'Denoiser baseline'
      }
    ])
  })

  it('matches the query against names, case-insensitively, and leaves other projects out', () => {
    expect(
      nativeChatResearchMentions(document, 'ws-1', 'cAnD').map((entry) => entry.label)
    ).toEqual(['Cand'])
    expect(nativeChatResearchMentions(document, 'ws-2', '')).toEqual([])
    expect(nativeChatResearchMentions(null, 'ws-1', '')).toEqual([])
  })
})

describe('demoteResearchRecordFiles', () => {
  const paths = ['.aster/.gitignore', 'paper/main.tex', '.aster/cache/x.png', 'train.py']
  it('lists the person files before the project records', () => {
    expect(demoteResearchRecordFiles(paths, '')).toEqual([
      'paper/main.tex',
      'train.py',
      '.aster/.gitignore',
      '.aster/cache/x.png'
    ])
  })
  it('keeps the ranking when the query asks for a dot path', () => {
    expect(demoteResearchRecordFiles(paths, '.as')).toEqual(paths)
  })
})
