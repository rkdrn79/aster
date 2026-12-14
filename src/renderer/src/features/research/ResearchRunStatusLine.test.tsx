// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ResearchRunStatusLine } from './ResearchRunStatusLine'

afterEach(cleanup)

describe('run status line', () => {
  it('reads exactly as before for a Run that stayed at home', () => {
    const { container } = render(<ResearchRunStatusLine facts={{ state: 'succeeded' }} />)
    expect(container).toHaveTextContent('Succeeded')
    expect(container).not.toHaveTextContent('·')
    expect(container).not.toHaveTextContent(' on ')
  })

  it('adds a quiet "on <server>" once the Run runs or ended on another server', () => {
    const { container, rerender } = render(
      <ResearchRunStatusLine
        facts={{
          state: 'succeeded',
          durationMs: 200_000,
          remote: { server: 'Beta', phase: 'ended' }
        }}
      />
    )
    expect(container).toHaveTextContent('Succeeded · 3m 20s·on Beta')
    rerender(
      <ResearchRunStatusLine
        facts={{
          state: 'failed',
          exitCode: 1,
          remote: { server: 'Beta', phase: 'failed-to-start' }
        }}
      />
    )
    expect(screen.getByText('could not start on Beta')).toBeInTheDocument()
  })

  it('says a Run is being sent or queued instead of running', () => {
    const { rerender } = render(
      <ResearchRunStatusLine
        facts={{ state: 'running', remote: { server: 'Beta', phase: 'shipping' } }}
      />
    )
    expect(screen.getByText('Sending to Beta')).toBeInTheDocument()
    expect(screen.queryByText(/Running/)).toBeNull()
    rerender(
      <ResearchRunStatusLine
        facts={{ state: 'unknown', remote: { server: 'Beta', phase: 'queued' } }}
      />
    )
    expect(screen.getByText('Queued on Beta')).toBeInTheDocument()
    expect(screen.queryByText('Status unknown')).toBeNull()
  })

  it('shows how a Run ended even if run.json still names a waiting phase', () => {
    render(
      <ResearchRunStatusLine
        facts={{ state: 'failed', exitCode: 2, remote: { server: 'Beta', phase: 'queued' } }}
      />
    )
    expect(screen.getByText('Failed · exit 2')).toBeInTheDocument()
    expect(screen.getByText('on Beta')).toBeInTheDocument()
  })
})
