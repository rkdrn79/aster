// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type StoreFile = {
  id: string
  isDirty?: boolean
  filePath?: string
  relativePath?: string
  worktreeId?: string
  mode?: string
}
type StoreState = {
  openFiles: StoreFile[]
  editorBufferIdOf: Record<string, string>
  editorBufferViews: Record<string, readonly string[]>
  closeFile: (fileId: string) => void
  openFile: (file: Omit<StoreFile, 'id'>, options?: { preview?: boolean }) => string
}

const store = vi.hoisted(() => {
  const state: StoreState = {
    openFiles: [],
    editorBufferIdOf: {},
    editorBufferViews: {},
    closeFile: () => {},
    openFile: () => ''
  }
  return { state }
})
const requestEditorFileClose = vi.hoisted(() =>
  vi.fn<(fileId: string, options?: { onClosed?: () => void }) => void>()
)

vi.mock('@/store', () => ({
  useAppStore: { getState: () => store.state }
}))
vi.mock('@/components/editor/editor-autosave', () => ({ requestEditorFileClose }))
type ToastOptions = { action?: { onClick: () => void } }
const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { message: vi.fn<(title: string, options: ToastOptions) => void>() })
)
vi.mock('sonner', () => ({ toast }))
vi.mock('./research-home-projects', () => ({
  buildResearchHomeProjects: () => [],
  findResearchActiveProject: () => ({ project: { key: 'project-a' }, workspace: null })
}))

import { closeResearchPanelTabs } from './research-panel-close'
import { useClosedResearchPanels } from './research-panel-closed-stack'
import {
  closeResearchPanel,
  openResearchPanel,
  reopenClosedResearchPanel,
  retargetResearchPanel,
  useResearchPanelDock
} from './research-panel-dock-store'
import {
  closeOtherResearchPanels,
  closeResearchPanelsToTheRight
} from './research-panel-dock-close-many'

const closeFile = vi.fn<(fileId: string) => void>()

beforeEach(() => {
  localStorage.clear()
  useResearchPanelDock.setState({ layouts: {} })
  useClosedResearchPanels.setState({ byProject: {} })
  closeFile.mockReset()
  requestEditorFileClose.mockReset()
  toast.mockReset()
  toast.message.mockReset()
  store.state.openFiles = [{ id: 'file-1' }, { id: 'file-2', isDirty: true }]
  store.state.closeFile = closeFile
})
afterEach(() => localStorage.clear())

describe('closing an Editor panel', () => {
  it('closes the file it showed so no hidden Code-layout tab is left', () => {
    const id = openResearchPanel({ kind: 'editor', target: 'file-1' })!
    closeResearchPanel(id)
    expect(closeFile).toHaveBeenCalledExactlyOnceWith('file-1')
    expect(requestEditorFileClose).not.toHaveBeenCalled()
  })

  it('asks to save a file with unsaved edits and keeps the panel until it is answered', () => {
    const id = openResearchPanel({ kind: 'editor', target: 'file-2' })!
    closeResearchPanel(id)
    expect(requestEditorFileClose).toHaveBeenCalledExactlyOnceWith('file-2', {
      onClosed: expect.any(Function)
    })
    expect(closeFile).not.toHaveBeenCalled()
    // "Cancel" never calls onClosed: the panel, and with it the edits, stay in view.
    expect(Object.keys(useResearchPanelDock.getState().layouts['project-a'].panels)).toContain(id)
  })

  it('closes the panel once the unsaved file has been saved or discarded', () => {
    const id = openResearchPanel({ kind: 'editor', target: 'file-2' })!
    closeResearchPanel(id)
    const onClosed = requestEditorFileClose.mock.calls[0][1]?.onClosed
    store.state.openFiles = [{ id: 'file-1' }]
    onClosed?.()
    expect(Object.keys(useResearchPanelDock.getState().layouts['project-a'].panels)).not.toContain(
      id
    )
    expect(closeFile).not.toHaveBeenCalled()
  })

  it('closes one of two docks showing the same unsaved file without asking', () => {
    openResearchPanel({ kind: 'editor', target: 'file-2' }, { projectKey: 'project-b' })
    const id = openResearchPanel({ kind: 'editor', target: 'file-2' })!
    closeResearchPanel(id)
    expect(requestEditorFileClose).not.toHaveBeenCalled()
    expect(Object.keys(useResearchPanelDock.getState().layouts['project-a'].panels)).not.toContain(
      id
    )
  })

  it('keeps the file while another project dock still shows it', () => {
    openResearchPanel({ kind: 'editor', target: 'file-1' }, { projectKey: 'project-b' })
    const id = openResearchPanel({ kind: 'editor', target: 'file-1' })!
    closeResearchPanel(id)
    expect(closeFile).not.toHaveBeenCalled()
  })

  it('leaves files alone when other kinds of panels close', () => {
    const id = openResearchPanel({ kind: 'files' })!
    closeResearchPanel(id)
    expect(closeFile).not.toHaveBeenCalled()
  })

  it('does nothing for a panel whose file is already closed', () => {
    store.state.openFiles = []
    const id = openResearchPanel({ kind: 'editor', target: 'gone' })!
    closeResearchPanel(id)
    expect(closeFile).not.toHaveBeenCalled()
    expect(requestEditorFileClose).not.toHaveBeenCalled()
  })
})

describe('closing an unsaved Editor panel along with other tabs', () => {
  const panelIds = (): string[] =>
    Object.keys(useResearchPanelDock.getState().layouts['project-a'].panels)

  it('closes the others but keeps the unsaved one until it is answered', () => {
    const files = openResearchPanel({ kind: 'files' })!
    const dirty = openResearchPanel({ kind: 'editor', target: 'file-2' })!
    const clean = openResearchPanel({ kind: 'editor', target: 'file-1' })!
    closeOtherResearchPanels(files)
    expect(panelIds()).toEqual(expect.arrayContaining([files, dirty]))
    expect(panelIds()).not.toContain(clean)
    expect(closeFile).toHaveBeenCalledExactlyOnceWith('file-1')
    expect(requestEditorFileClose).toHaveBeenCalledExactlyOnceWith('file-2', {
      onClosed: expect.any(Function)
    })
    store.state.openFiles = []
    requestEditorFileClose.mock.calls[0][1]?.onClosed?.()
    expect(panelIds()).toEqual([files])
  })

  it('keeps an unsaved one to the right until it is answered', () => {
    const files = openResearchPanel({ kind: 'files' })!
    const dirty = openResearchPanel({ kind: 'editor', target: 'file-2' })!
    closeResearchPanelsToTheRight(files)
    expect(panelIds()).toContain(dirty)
    expect(requestEditorFileClose).toHaveBeenCalledOnce()
  })

  it('asks once for a file two closing panels show, and closes both after', () => {
    const files = openResearchPanel({ kind: 'files' })!
    const first = openResearchPanel({ kind: 'editor', target: 'file-2' })!
    const second = openResearchPanel({ kind: 'editor', target: 'file-1' })!
    retargetResearchPanel(second, 'file-2')
    closeOtherResearchPanels(files)
    expect(panelIds()).toEqual(expect.arrayContaining([first, second]))
    expect(requestEditorFileClose).toHaveBeenCalledOnce()
    store.state.openFiles = []
    requestEditorFileClose.mock.calls[0][1]?.onClosed?.()
    expect(panelIds()).toEqual([files])
  })

  it('⌘W and the tab close button ask instead of closing, with no toast', () => {
    const dirty = openResearchPanel({ kind: 'editor', target: 'file-2' })!
    closeResearchPanelTabs(dirty, 'project-a')
    expect(panelIds()).toContain(dirty)
    expect(requestEditorFileClose).toHaveBeenCalledOnce()
    expect(toast).not.toHaveBeenCalled()
  })
})

describe('a full dock with unsaved files', () => {
  const layout = () => useResearchPanelDock.getState().layouts['project-a']
  const panelTargets = (): (string | null)[] =>
    Object.values(layout().panels).map((panel) => panel.target)

  it('never lets an Editor tab with unsaved edits go to make room', () => {
    openResearchPanel({ kind: 'editor', target: 'file-2' })
    for (let index = 0; index < 11; index += 1) {
      openResearchPanel({ kind: 'terminal', target: `t${index}` })
    }
    openResearchPanel({ kind: 'figures' })
    expect(panelTargets()).toContain('file-2')
    expect(panelTargets()).not.toContain('t0')
    expect(panelTargets()).toHaveLength(12)
    expect(requestEditorFileClose).not.toHaveBeenCalled()
  })

  it('asks when every hidden tab is unsaved, and opens once the person closed the oldest', () => {
    store.state.openFiles = Array.from({ length: 12 }, (_, index) => ({
      id: `d${index}`,
      isDirty: true
    }))
    for (let index = 0; index < 12; index += 1) {
      openResearchPanel({ kind: 'editor', target: `d${index}` })
    }
    expect(openResearchPanel({ kind: 'figures' })).toBeNull()
    expect(panelTargets()).toHaveLength(12)
    expect(toast.message).toHaveBeenCalledOnce()
    toast.message.mock.calls[0][1].action?.onClick()
    expect(requestEditorFileClose).toHaveBeenCalledExactlyOnceWith('d0', {
      onClosed: expect.any(Function)
    })
    store.state.openFiles = store.state.openFiles.filter((file) => file.id !== 'd0')
    requestEditorFileClose.mock.calls[0][1]?.onClosed?.()
    expect(panelTargets()).not.toContain('d0')
    expect(Object.values(layout().panels).map((panel) => panel.kind)).toContain('figures')
  })
})

describe('reopening a closed Editor panel', () => {
  it('opens its file again and shows it in a panel where it was', () => {
    const file = {
      id: 'file-1',
      filePath: '/work/paper/notes.tex',
      relativePath: 'notes.tex',
      worktreeId: 'work',
      mode: 'edit'
    }
    store.state.openFiles = [file]
    const openFile = vi.fn<StoreState['openFile']>(() => 'file-1b')
    store.state.openFile = openFile
    const id = openResearchPanel({ kind: 'editor', target: 'file-1' })
    closeResearchPanel(id ?? '')
    store.state.openFiles = []
    const reopened = reopenClosedResearchPanel()
    expect(openFile).toHaveBeenCalledWith(
      expect.objectContaining({ filePath: '/work/paper/notes.tex', relativePath: 'notes.tex' }),
      expect.objectContaining({ preview: false })
    )
    expect(useResearchPanelDock.getState().layouts['project-a'].panels[reopened ?? '']).toEqual(
      expect.objectContaining({ kind: 'editor', target: 'file-1b' })
    )
  })
})
