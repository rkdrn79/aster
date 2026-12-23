// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { i18n } from '@/i18n/i18n'
import ko from '@/i18n/locales/ko.json'

type AppState = {
  activeView: string
  unifiedTabsByWorktree: Record<string, unknown[]>
  keybindings: undefined
}

const app = vi.hoisted(() => {
  const state: AppState = {
    activeView: 'research-hub',
    unifiedTabsByWorktree: {},
    keybindings: undefined
  }
  return { state }
})
const calls = vi.hoisted(() => ({
  openView: vi.fn(),
  openPanel: vi.fn(),
  openByIndex: vi.fn()
}))

vi.mock('@/store', () => ({
  useAppStore: Object.assign((select: (state: typeof app.state) => unknown) => select(app.state), {
    getState: () => app.state
  })
}))
vi.mock('@/lib/shortcut-platform', () => ({ getShortcutPlatform: () => 'darwin' }))
vi.mock('./ResearchHubPage', async () => {
  const { useResearchPageHeaderChrome } = await import('./research-page-header-chrome')
  return {
    ResearchHubPage: () => {
      const chrome = useResearchPageHeaderChrome()
      return (
        <header data-testid="hub-header" style={{ paddingLeft: chrome?.leftInset }}>
          {chrome?.leading}
          <span>chat tabs</span>
          {chrome?.trailing}
        </header>
      )
    }
  }
})
vi.mock('./ResearchPreviewPage', async () => {
  const { useResearchPageHeaderChrome } = await import('./research-page-header-chrome')
  return {
    ResearchPreviewPage: ({ page }: { page: string }) => {
      const chrome = useResearchPageHeaderChrome()
      return (
        <header>
          {chrome?.leading}
          <span>{page}</span>
        </header>
      )
    }
  }
})
vi.mock('./ResearchWindowHostBanner', () => ({ ResearchWindowHostBanner: () => null }))
vi.mock('./ResearchWindowEditorCloseHost', () => ({ ResearchWindowEditorCloseHost: () => null }))
vi.mock('./research-file-open', () => ({ useResearchFileOpenRouting: vi.fn() }))
vi.mock('@/hooks/useEditorExternalWatch', () => ({ useEditorExternalWatch: vi.fn() }))
vi.mock('./research-navigation', () => ({
  isResearchPage: (view: string) => view.startsWith('research-'),
  openResearchView: calls.openView
}))
vi.mock('./research-panel-dock-store', () => ({ openResearchPanel: calls.openPanel }))
vi.mock('./research-page-shortcuts', () => ({ openResearchPageByIndex: calls.openByIndex }))
vi.mock('./research-hub-chat', () => ({ bindResearchHubChat: vi.fn() }))
vi.mock('./research-workspace-context', () => ({
  selectResearchWorkspaceContext: () => ({ hostId: 'local' })
}))

import { ResearchWindowHub } from './ResearchWindowHub'

const target = { page: 'research-writing' as const, workspaceId: 'wt-1', hostId: 'local' }

function renderHub(ready = true, onOpenInMain = vi.fn()): void {
  render(
    <TooltipProvider>
      <ResearchWindowHub
        target={target}
        ready={ready}
        waitingForMain={false}
        onOpenInMain={onOpenInMain}
      />
    </TooltipProvider>
  )
}

beforeEach(async () => {
  app.state.activeView = 'research-hub'
  vi.clearAllMocks()
  i18n.addResourceBundle('ko', 'translation', ko, true, true)
  await i18n.changeLanguage('ko')
})
afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
})

describe('a project window', () => {
  it("is its project's hub, its header the title bar: clear of the traffic lights, with the way back to the main window", () => {
    const onOpenInMain = vi.fn()
    renderHub(true, onOpenInMain)
    const header = screen.getByTestId('hub-header')
    expect(header.style.paddingLeft).toContain('var(--ui-zoom-factor')
    // The hub's own heading names the project; the window adds nothing before it.
    expect(screen.queryByRole('button', { name: '대화로 돌아가기' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '메인 창에서 열기' }))
    expect(onOpenInMain).toHaveBeenCalledOnce()
  })

  it('opens on the page it was opened for, as a panel beside the chat', () => {
    renderHub()
    expect(calls.openPanel).toHaveBeenCalledWith({ kind: 'manuscript' })
    expect(calls.openView).toHaveBeenCalledWith('research-hub')
  })

  it('waits for the main window in Korean before it can show the hub', () => {
    renderHub(false)
    expect(screen.getByRole('status').textContent).toBe('불러오는 중…')
    expect(calls.openPanel).not.toHaveBeenCalled()
  })

  it('opens pages with ⌘1… in the sidebar order, as the main window does', () => {
    renderHub()
    fireEvent.keyDown(window, { key: '3', code: 'Digit3', metaKey: true })
    expect(calls.openByIndex).toHaveBeenCalledWith(2)
  })

  it('goes back to the hub from a full page, with its back button or ⌘W', () => {
    app.state.activeView = 'research-runs'
    renderHub()
    expect(screen.getByText('research-runs')).toBeTruthy()
    calls.openView.mockClear()
    fireEvent.click(screen.getByRole('button', { name: '대화로 돌아가기' }))
    expect(calls.openView).toHaveBeenCalledWith('research-hub')
    calls.openView.mockClear()
    fireEvent.keyDown(window, { key: 'w', code: 'KeyW', metaKey: true })
    expect(calls.openView).toHaveBeenCalledWith('research-hub')
  })
})
