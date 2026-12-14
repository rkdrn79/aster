// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import type { ResearchRunManifest } from '../../../../shared/research/research-run-manifest'
import { ResearchRunDetails } from './ResearchRunDetails'

afterEach(cleanup)

const run: ResearchRunRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  experimentId: '22222222-2222-4222-8222-222222222222',
  name: 'seed-2',
  hostId: 'local',
  workspaceId: 'wt-1',
  workspacePath: '/proj',
  sourcePath: '/proj/.aster/experiments/lora/runs/seed-2/metrics.jsonl',
  format: 'jsonl',
  logPath: null,
  configPath: null,
  manifestPath: '/proj/.aster/experiments/lora/runs/seed-2/run.json',
  execution: 'running',
  reportedBy: 'manifest',
  observedAt: null,
  createdAt: '2026-12-14T09:00:00.000Z'
}

function renderDetails(manifest: ResearchRunManifest | null): void {
  render(<ResearchRunDetails run={run} manifest={manifest} observation={null} durationMs={null} />)
}

describe('run details for a Run sent to another server', () => {
  it('adds nothing for a Run that stayed at home', () => {
    renderDetails({ schemaVersion: 1 })
    expect(screen.queryByText('Sent to')).toBeNull()
    expect(screen.queryByText('Route')).toBeNull()
    expect(screen.queryByText(/Left on/)).toBeNull()
  })

  it('says where it went, how far it is, and what was copied back', () => {
    renderDetails({
      schemaVersion: 1,
      remote: {
        server: 'Beta',
        phase: 'queued',
        launcher: 'slurm',
        jobId: '4821',
        syncedAt: '2026-12-14T09:30:00.000Z',
        error: 'The last copy back timed out'
      }
    })
    expect(screen.getByText('Sent to').nextElementSibling).toHaveTextContent(
      'Beta · Queued · SLURM job 4821'
    )
    expect(screen.getByText('Remote problem').nextElementSibling).toHaveTextContent(
      'The last copy back timed out'
    )
    expect(screen.getByText('Results copied back')).toBeInTheDocument()
    // A Run from before routes went the only way there was.
    expect(screen.getByText('Route').nextElementSibling).toHaveTextContent(
      'Through the Aster desktop'
    )
  })

  it('says a Run the home server sent through the person’s relay went that way', () => {
    renderDetails({
      schemaVersion: 1,
      remote: { server: 'Beta', phase: 'running', route: 'relay', mirror: 'mir_AAAAAAAAAAAA' }
    })
    expect(screen.getByText('Route').nextElementSibling).toHaveTextContent('Through your relay')
  })

  it('shows what the Run has proved beside where it went, and nothing for a Run kept at home', () => {
    render(
      <ResearchRunDetails
        run={run}
        manifest={{
          schemaVersion: 1,
          remote: { server: 'Beta', phase: 'ended', launcher: 'slurm', jobId: '4821' }
        }}
        observation={null}
        durationMs={null}
        stage="measured"
      />
    )
    expect(screen.getByText('Sent to').nextElementSibling).toHaveTextContent(
      'Beta · Ended · SLURM job 4821Run · measured'
    )
    cleanup()
    render(
      <ResearchRunDetails
        run={run}
        manifest={{ schemaVersion: 1 }}
        observation={null}
        durationMs={null}
        stage="measured"
      />
    )
    expect(screen.queryByText('Run · measured')).toBeNull()
  })

  it('gives the plain reason when the launch could not start', () => {
    renderDetails({
      schemaVersion: 1,
      remote: { server: 'Beta', phase: 'failed-to-start', error: 'Less than 2 GiB free on Beta' }
    })
    expect(screen.getByText('Why it could not start').nextElementSibling).toHaveTextContent(
      'Less than 2 GiB free on Beta'
    )
    expect(screen.queryByText('Remote problem')).toBeNull()
  })

  it('names the big files that stayed on the server, with no way to download them', () => {
    renderDetails({
      schemaVersion: 1,
      remote: {
        server: 'Beta',
        phase: 'ended',
        artifacts: ['ckpt/best.pt@Beta', 'ckpt/last.pt@Beta']
      }
    })
    const files = screen.getByText('Left on Beta').nextElementSibling
    if (!(files instanceof HTMLElement)) {
      throw new Error('the list of files is missing')
    }
    expect(
      within(files)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['ckpt/best.pt@Beta', 'ckpt/last.pt@Beta'])
    expect(within(files).queryByRole('button')).toBeNull()
    expect(within(files).queryByRole('link')).toBeNull()
  })
})
