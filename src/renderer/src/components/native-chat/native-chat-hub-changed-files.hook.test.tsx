// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  shown: false,
  openDetectedFilePath: vi.fn(),
  openResearchSidebarPanel: vi.fn()
}))

vi.mock('../../store', () => ({
  useAppStore: Object.assign((select: (state: unknown) => unknown) => select({}), {
    getState: () => ({})
  })
}))
vi.mock('@/components/terminal-pane/terminal-file-open-routing', () => ({
  openDetectedFilePath: mocks.openDetectedFilePath
}))
vi.mock('@/features/research/research-file-open', () => ({
  researchHubShowsWorkspace: () => mocks.shown,
  openResearchSidebarPanel: mocks.openResearchSidebarPanel
}))
vi.mock('@/lib/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => null
}))
vi.mock('./native-chat-link-target-actions', () => ({
  nativeChatFileOpenDeps: (
    target: { absolutePath: string },
    context: { worktreeId: string },
    preferDiff: boolean
  ) => ({ target: target.absolutePath, worktreeId: context.worktreeId, preferDiff })
}))

import { useNativeChatHubChangedFiles } from './native-chat-hub-changed-files'

const RUNTIME = { worktreeId: 'wt-1', worktreePath: '/work/p' }

beforeEach(() => {
  mocks.shown = false
  vi.clearAllMocks()
})

describe('useNativeChatHubChangedFiles', () => {
  it('is null while the hub is not showing this chat’s project, or the chat has no workspace', () => {
    expect(renderHook(() => useNativeChatHubChangedFiles(RUNTIME)).result.current).toBeNull()
    mocks.shown = true
    expect(renderHook(() => useNativeChatHubChangedFiles(null)).result.current).toBeNull()
    expect(
      renderHook(() => useNativeChatHubChangedFiles({ worktreeId: 'wt-1', worktreePath: null }))
        .result.current
    ).toBeNull()
  })

  it('opens a changed file as its diff and the Changes panel from the hub', () => {
    mocks.shown = true
    const { result } = renderHook(() => useNativeChatHubChangedFiles(RUNTIME))
    result.current?.openFile('src/model.py')
    expect(mocks.openDetectedFilePath).toHaveBeenCalledWith('/work/p/src/model.py', null, null, {
      target: '/work/p/src/model.py',
      worktreeId: 'wt-1',
      preferDiff: true
    })
    result.current?.openChanges()
    expect(mocks.openResearchSidebarPanel).toHaveBeenCalledWith('changes')
  })

  it('shows a file inside the project by its relative path and anything else as written', () => {
    mocks.shown = true
    const { result } = renderHook(() => useNativeChatHubChangedFiles(RUNTIME))
    expect(result.current?.displayPath('/work/p/paper/main.tex')).toBe('paper/main.tex')
    expect(result.current?.displayPath('/elsewhere/notes.md')).toBe('/elsewhere/notes.md')
    expect(result.current?.displayPath('/work/p')).toBe('/work/p')
  })
})
