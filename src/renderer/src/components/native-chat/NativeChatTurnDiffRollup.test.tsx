// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NativeChatTurnDiff } from './native-chat-turn-diffs'

const hub = vi.hoisted(() => {
  const state: {
    files: {
      openFile: (path: string) => void
      openChanges: () => void
      displayPath: (path: string) => string
    } | null
  } = {
    files: null
  }
  return state
})

vi.mock('./native-chat-hub-changed-files', () => ({
  useNativeChatHubChangedFiles: () => hub.files
}))
vi.mock('./NativeChatDiffCard', () => ({ NativeChatDiffCard: () => null }))

import { NativeChatTurnDiffRollup } from './NativeChatTurnDiffRollup'

function target(editKey: string) {
  return { messageId: 'm1', editKey, fileIndex: 0 }
}

function diff(paths: string[]): NativeChatTurnDiff {
  return {
    files: paths.map((path, index) => ({
      path,
      added: 3,
      removed: 1,
      truncated: false,
      target: target(`e${index}`),
      edits: []
    })),
    added: 3 * paths.length,
    removed: paths.length,
    truncated: false
  }
}

beforeEach(() => {
  hub.files = null
})
afterEach(cleanup)

describe('NativeChatTurnDiffRollup', () => {
  it('keeps the plain "changed files" row and inline reveal outside the Research hub', () => {
    const onReveal = vi.fn()
    render(
      <NativeChatTurnDiffRollup
        diff={diff(['/w/a.py', '/w/b.py'])}
        onReveal={onReveal}
        agentName="Claude"
      />
    )
    expect(screen.getByText('2 changed files')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open Changes' })).toBeNull()
    fireEvent.click(screen.getByText('2 changed files'))
    fireEvent.click(screen.getByText('/w/a.py'))
    expect(onReveal).toHaveBeenCalledWith(target('e0'))
  })

  it('names the agent in the hub, opens a file as its diff in the Editor, and offers Open Changes', () => {
    const openFile = vi.fn()
    const openChanges = vi.fn()
    hub.files = { openFile, openChanges, displayPath: (path) => path.replace('/w/', '') }
    const onReveal = vi.fn()
    render(
      <NativeChatTurnDiffRollup
        diff={diff(['/w/a.py', '/w/b.py', '/w/c.py'])}
        onReveal={onReveal}
        agentName="Claude"
      />
    )
    expect(screen.getByText('Claude changed 3 files')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Claude changed 3 files'))
    // The row reads the project's relative path, and opens the file the agent wrote.
    fireEvent.click(screen.getByText('b.py'))
    expect(openFile).toHaveBeenCalledWith('/w/b.py')
    expect(onReveal).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open Changes' }))
    expect(openChanges).toHaveBeenCalledOnce()
  })

  it('says "1 file" for a single change, with the agent that made it', () => {
    hub.files = { openFile: vi.fn(), openChanges: vi.fn(), displayPath: (path) => path }
    render(
      <NativeChatTurnDiffRollup diff={diff(['/w/a.py'])} onReveal={vi.fn()} agentName="Codex" />
    )
    expect(screen.getByText('Codex changed 1 file')).toBeInTheDocument()
  })
})
