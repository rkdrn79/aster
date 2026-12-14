// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ResearchComputeServerRow } from './research-compute-servers'
import { ResearchComputeServerList } from './ResearchComputeServerList'

afterEach(cleanup)

function row(overrides: Partial<ResearchComputeServerRow>): ResearchComputeServerRow {
  return {
    targetId: 't',
    label: 'Server',
    read: true,
    connected: true,
    state: 'reachable',
    message: null,
    gpus: null,
    remoteRuns: 0,
    ...overrides
  }
}

const rows = [
  row({
    targetId: 'a',
    label: 'Beta',
    gpus: { free: 4, total: 8, pendingJobs: 0, slurm: true },
    remoteRuns: 2
  }),
  row({
    targetId: 'b',
    label: 'ALPHA',
    gpus: { free: 0, total: 8, pendingJobs: 5, slurm: true }
  }),
  row({ targetId: 'c', label: 'GAMMA', state: 'unreachable', message: 'ssh: timed out' }),
  row({ targetId: 'd', label: 'Lab box', read: false, connected: false, state: 'not-read' }),
  row({ targetId: 'e', label: 'CPU box' })
]

describe('server list', () => {
  it('lists every server with its reachability and free GPUs', () => {
    render(<ResearchComputeServerList rows={rows} onCheck={vi.fn()} />)
    const items = screen.getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'BetaReachableRuns on this server: 24/8 GPUs free · 0 pending',
      'ALPHAReachable0/8 GPUs free · 5 pending',
      'GAMMANot reachable',
      'Lab boxNot checkedCheck',
      'CPU boxReachableNo GPUs found'
    ])
    expect(screen.getByText('Not reachable')).toHaveAttribute('title', 'ssh: timed out')
  })

  it('counts the Runs sent to a server only where there are some', () => {
    render(<ResearchComputeServerList rows={rows} onCheck={vi.fn()} />)
    expect(screen.getAllByText(/Runs on this server/)).toHaveLength(1)
    const beta = screen.getByText('Beta').closest('li')
    if (!beta) {
      throw new Error('the Beta row is missing')
    }
    expect(within(beta).getByText('Runs on this server: 2')).toBeInTheDocument()
  })

  it('offers one click to check a server that is not read yet', () => {
    const onCheck = vi.fn()
    render(<ResearchComputeServerList rows={rows} onCheck={onCheck} />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Check Lab box' }))
    expect(onCheck).toHaveBeenCalledWith('d')
  })

  it('draws nothing without a registered server', () => {
    const { container } = render(<ResearchComputeServerList rows={[]} onCheck={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
