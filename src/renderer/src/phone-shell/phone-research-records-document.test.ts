import { describe, expect, it } from 'vitest'
import { researchDocumentSchema } from '../../../shared/research/research-records'
import {
  buildPhoneResearchDocument,
  catalogExperimentsOf,
  derivedExperimentId,
  type PhoneRecordsWorkspace
} from './phone-research-records-document'

const workspace = (overrides: Partial<PhoneRecordsWorkspace> = {}): PhoneRecordsWorkspace => ({
  workspaceId: 'repo-1::/work/lora',
  workspacePath: '/work/lora',
  hostId: 'runtime:web-vega',
  projectId: null,
  experiments: [
    { slug: 'lora-rank', name: 'LoRA rank' },
    { slug: 'seeds', name: '  ' }
  ],
  ...overrides
})

describe('the phone research document', () => {
  it('lists one Experiment per catalog entry, bound to its server and workspace', () => {
    const document = buildPhoneResearchDocument([workspace()], 3, '2026-12-15T12:00:00.000Z')
    expect(document.revision).toBe(3)
    expect(
      document.experiments.map((e) => [e.catalogSlug, e.name, e.hostId, e.workspaceId])
    ).toEqual([
      ['lora-rank', 'LoRA rank', 'runtime:web-vega', 'repo-1::/work/lora'],
      ['seeds', 'seeds', 'runtime:web-vega', 'repo-1::/work/lora']
    ])
    expect(document.experiments.every((e) => !e.archived && e.workspacePath === '/work/lora')).toBe(
      true
    )
  })

  it('is a document the desktop code accepts', () => {
    const document = buildPhoneResearchDocument([workspace()], 1, '2026-12-15T12:00:00.000Z')
    expect(researchDocumentSchema.safeParse(document).success).toBe(true)
  })

  it('gives an Experiment the same id every time, and another id on another server', () => {
    const first = derivedExperimentId('runtime:a', 'w', 'lora-rank')
    expect(derivedExperimentId('runtime:a', 'w', 'lora-rank')).toBe(first)
    expect(derivedExperimentId('runtime:b', 'w', 'lora-rank')).not.toBe(first)
    expect(derivedExperimentId('runtime:a', 'w', 'other')).not.toBe(first)
  })

  it('has no Experiments for a workspace whose catalog has not been read', () => {
    expect(catalogExperimentsOf(undefined)).toEqual([])
    expect(catalogExperimentsOf({ status: 'loading' })).toEqual([])
    expect(buildPhoneResearchDocument([], 1, '').experiments).toEqual([])
  })
})
