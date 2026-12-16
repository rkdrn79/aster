// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ResearchComputeJobEntry } from './research-compute-usage'
import { ResearchSlurmJobTable } from './ResearchSlurmJobTable'

afterEach(cleanup)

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
    timeUsed: '1:02:03',
    timeLimit: '1-00:00:00',
    submitTime: null,
    startTime: '2026-12-16T01:00:00',
    workDir: '/home/me/denoisers',
    command: '/home/me/denoisers/train.sbatch',
    comment: null
  }
}

describe('ResearchSlurmJobTable row menu', () => {
  it('copies the job ID from the row menu that right-click opens, and offers the row actions', async () => {
    const writeClipboardText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('api', { ui: { writeClipboardText } })
    const onCancel = vi.fn()
    const onLinkFolder = vi.fn()
    render(<ResearchSlurmJobTable entries={[entry]} actions={{ onCancel, onLinkFolder }} />)
    fireEvent.contextMenu(screen.getByText('cand-seed3'))
    const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent?.trim())
    expect(items).toEqual([
      'Copy job ID',
      'Copy work folder',
      'Copy command',
      'Link folder',
      'Cancel job…'
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy job ID' }))
    expect(writeClipboardText).toHaveBeenCalledWith('481516')
    vi.unstubAllGlobals()
  })
})

describe('ResearchSlurmJobTable open log', () => {
  it('offers Open log first in the row menu and runs it', async () => {
    const onOpenLog = vi.fn()
    render(<ResearchSlurmJobTable entries={[entry]} actions={{ onOpenLog }} />)
    fireEvent.contextMenu(screen.getByText('cand-seed3'))
    const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent?.trim())
    expect(items[0]).toBe('Open log')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open log' }))
    expect(onOpenLog).toHaveBeenCalledWith(entry)
  })

  it('opens the log on a double-click of the row, but not of the job ID or a button', () => {
    const onOpenLog = vi.fn()
    render(<ResearchSlurmJobTable entries={[entry]} actions={{ onOpenLog }} />)
    fireEvent.doubleClick(screen.getByText('481516'))
    expect(onOpenLog).not.toHaveBeenCalled()
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Actions for job 481516' }))
    expect(onOpenLog).not.toHaveBeenCalled()
    fireEvent.doubleClick(screen.getByText('cand-seed3'))
    expect(onOpenLog).toHaveBeenCalledOnce()
  })

  it('has no Open log and no double-click action when the window cannot open logs', async () => {
    render(<ResearchSlurmJobTable entries={[entry]} actions={{}} />)
    fireEvent.doubleClick(screen.getByText('cand-seed3'))
    fireEvent.contextMenu(screen.getByText('cand-seed3'))
    const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent?.trim())
    expect(items).not.toContain('Open log')
  })
})
