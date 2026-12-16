// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchComputeJobEntry } from './research-compute-usage'
import { ResearchSlurmLogDialog } from './ResearchSlurmLogDialog'

const entry: ResearchComputeJobEntry = {
  targetId: 'vip',
  hostLabel: 'VEGA',
  attribution: null,
  job: {
    jobId: '481516',
    name: 'cand-seed3',
    state: 'R',
    reason: null,
    partition: 'a100',
    nodeCount: 1,
    nodes: 'gpu07',
    gpuCount: 4,
    timeUsed: null,
    timeLimit: null,
    submitTime: null,
    startTime: null,
    workDir: '/home/me/denoisers',
    command: null,
    comment: null
  }
}

const jobLog = vi.fn()

beforeEach(() => {
  vi.stubGlobal('api', {
    researchCompute: { jobLog },
    ui: { writeClipboardText: vi.fn().mockResolvedValue(undefined) }
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  jobLog.mockReset()
})

function renderDialog(onFollow = vi.fn().mockReturnValue(null), folders: string[] = []) {
  const onClose = vi.fn()
  render(
    <ResearchSlurmLogDialog
      entry={entry}
      dial={false}
      folders={folders}
      onFollow={onFollow}
      onClose={onClose}
    />
  )
  return { onFollow, onClose }
}

describe('ResearchSlurmLogDialog', () => {
  it('shows the exact command for a confirmed path and follows it only on the button', async () => {
    jobLog.mockResolvedValue({ ok: true, path: '/home/me/logs/a.out', home: '/home/me' })
    const { onFollow, onClose } = renderDialog()
    expect(await screen.findByText('tail -n 200 -f /home/me/logs/a.out')).toBeInTheDocument()
    expect(jobLog).toHaveBeenCalledWith({ targetId: 'vip', jobId: '481516', dial: false })
    expect(onFollow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Follow log' }))
    expect(onFollow).toHaveBeenCalledWith(entry, '/home/me/logs/a.out')
    expect(onClose).toHaveBeenCalled()
  })

  it('accepts a path inside a project folder outside the home', async () => {
    jobLog.mockResolvedValue({ ok: true, path: '/data/lab/run/a.out', home: '/home/me' })
    renderDialog(undefined, ['/data/lab'])
    expect(await screen.findByRole('button', { name: 'Follow log' })).toBeInTheDocument()
  })

  it('refuses a path outside the home and project folders: no follow button, a plain reason', async () => {
    jobLog.mockResolvedValue({ ok: true, path: '/var/log/slurm/a.out', home: '/home/me' })
    const { onFollow } = renderDialog()
    expect(await screen.findByText(/outside your home and project folders/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Follow log' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Copy path' })).toBeInTheDocument()
    expect(onFollow).not.toHaveBeenCalled()
  })

  it('says what went wrong and offers a retry when the host cannot say', async () => {
    jobLog.mockResolvedValueOnce({ ok: false, message: 'This host is not connected.' })
    renderDialog()
    expect(await screen.findByText('This host is not connected.')).toBeInTheDocument()
    jobLog.mockResolvedValueOnce({ ok: true, path: '/home/me/a.out', home: '/home/me' })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Follow log' })).toBeInTheDocument()
    )
  })

  it('keeps the dialog open with the reason when no Terminal could follow', async () => {
    jobLog.mockResolvedValue({ ok: true, path: '/home/me/a.out', home: '/home/me' })
    const { onClose } = renderDialog(vi.fn().mockReturnValue('No open project lives on VEGA.'))
    fireEvent.click(await screen.findByRole('button', { name: 'Follow log' }))
    expect(await screen.findByText('No open project lives on VEGA.')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })
})
