// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ResearchFigureCarefulCard } from './ResearchFigureCarefulCard'
import type { CarefulState } from './use-figure-careful'

// The art director is a worker, so it is in no chat list; the figure's own status names it and
// opens its chat.

const state: CarefulState = {
  record: {
    rounds: 3,
    startedAt: '2026-12-18T01:00:00.000Z',
    sketches: [],
    chose: { name: 's2', why: 'clearest flow', by: 'agent' },
    reviews: [],
    done: null,
    wantCritic: '2026-12-18T01:05:00.000Z',
    updatedAt: null
  },
  critic: {
    address: 'orca_session_id:critic-0001',
    agent: 'codex',
    startedAt: '2026-12-18T01:05:10.000Z'
  },
  sketches: []
}

afterEach(cleanup)

describe('the art director in the figure’s status', () => {
  it('opens the art director’s chat from its name', () => {
    const onOpenCritic = vi.fn()
    render(
      <ResearchFigureCarefulCard
        state={state}
        pick="agent"
        onPick={null}
        onOpenCritic={onOpenCritic}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Art director: codex chat' }))
    expect(onOpenCritic).toHaveBeenCalledWith('critic-0001')
  })

  it('stays plain text with no art director yet, or nothing to open it with', () => {
    const { rerender } = render(
      <ResearchFigureCarefulCard
        state={{ ...state, critic: null }}
        pick="agent"
        onPick={null}
        onOpenCritic={vi.fn()}
      />
    )
    expect(screen.queryByRole('button', { name: /Art director/ })).toBeNull()
    expect(screen.getByText('Art director starts at the first review')).toBeInTheDocument()
    rerender(<ResearchFigureCarefulCard state={state} pick="agent" onPick={null} />)
    expect(screen.queryByRole('button', { name: /Art director/ })).toBeNull()
    expect(screen.getByText('Art director: codex chat')).toBeInTheDocument()
  })
})
