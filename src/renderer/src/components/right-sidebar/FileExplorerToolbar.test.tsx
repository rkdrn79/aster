import { describe, expect, it, vi } from 'vitest'
import { Ellipsis, ListCollapse, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenuCheckboxItem, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { WorktreeOpenInMenuItems } from '@/components/sidebar/WorktreeOpenInMenu'
import { FileExplorerToolbar } from './FileExplorerToolbar'
import { visit, type ReactElementLike } from './file-explorer-element-tree-test-harness'

function findRefreshButton(node: unknown): ReactElementLike {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (entry.type === Button && entry.props['aria-label'] === 'Refresh explorer') {
      found = entry
    }
  })
  if (!found) {
    throw new Error('refresh button not found')
  }
  return found
}

function findCollapseAllButton(node: unknown): ReactElementLike {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (entry.type === Button && entry.props['aria-label'] === 'Collapse all') {
      found = entry
    }
  })
  if (!found) {
    throw new Error('collapse all button not found')
  }
  return found
}

function findMoreActionsButton(node: unknown): ReactElementLike {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (entry.type === Button && entry.props['aria-label'] === 'More explorer actions') {
      found = entry
    }
  })
  if (!found) {
    throw new Error('more explorer actions button not found')
  }
  return found
}

function queryMoreActionsButton(node: unknown): ReactElementLike | null {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (entry.type === Button && entry.props['aria-label'] === 'More explorer actions') {
      found = entry
    }
  })
  return found
}

function findGitIgnoredMenuItem(node: unknown): ReactElementLike {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (
      entry.type === DropdownMenuCheckboxItem &&
      entry.props.children === 'Show Git ignored files'
    ) {
      found = entry
    }
  })
  if (!found) {
    throw new Error('git ignored menu item not found')
  }
  return found
}

function findDotfilesMenuItem(node: unknown): ReactElementLike {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (entry.type === DropdownMenuCheckboxItem && entry.props.children === 'Show dotfiles') {
      found = entry
    }
  })
  if (!found) {
    throw new Error('dotfiles menu item not found')
  }
  return found
}

function queryGitIgnoredMenuItem(node: unknown): ReactElementLike | null {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (
      entry.type === DropdownMenuCheckboxItem &&
      entry.props.children === 'Show Git ignored files'
    ) {
      found = entry
    }
  })
  return found
}

function findOpenInMenuItems(node: unknown): ReactElementLike {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (entry.type === WorktreeOpenInMenuItems) {
      found = entry
    }
  })
  if (!found) {
    throw new Error('open in menu items not found')
  }
  return found
}

function findRepoNameLabel(node: unknown, repoName: string): ReactElementLike {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (entry.type === 'span' && entry.props.title === repoName) {
      found = entry
    }
  })
  if (!found) {
    throw new Error('repo name label not found')
  }
  return found
}

function getToolbarButtonLabels(node: unknown): unknown[] {
  const labels: unknown[] = []
  visit(node, (entry) => {
    if (entry.type === Button) {
      labels.push(entry.props['aria-label'])
    }
  })
  return labels
}

function hasIcon(node: unknown, icon: unknown): boolean {
  let found = false
  visit(node, (entry) => {
    if (entry.type === icon) {
      found = true
    }
  })
  return found
}

function makeRefreshState(
  overrides: Partial<{
    isRefreshing: boolean
    showRefreshSpinner: boolean
    handleRefresh: () => void
  }> = {}
) {
  return {
    isRefreshing: false,
    showRefreshSpinner: false,
    handleRefresh: vi.fn(),
    ...overrides
  }
}

function makeToolbar(overrides: Partial<Parameters<typeof FileExplorerToolbar>[0]> = {}) {
  return FileExplorerToolbar({
    repoName: 'orca',
    worktreePath: '/tmp/orca',
    connectionId: null,
    refresh: makeRefreshState(),
    canRefresh: true,
    canCollapseAll: false,
    onCollapseAll: vi.fn(),
    showGitIgnoredFilesToggle: true,
    showGitIgnoredFiles: true,
    onToggleGitIgnoredFiles: vi.fn(),
    showDotfiles: true,
    onToggleDotfiles: vi.fn(),
    ...overrides
  })
}

const downloadFolderAsZip = vi.hoisted(() => vi.fn())
vi.mock('./file-explorer-folder-zip', () => ({ downloadFolderAsZip }))

function findMenuItemByLabel(node: unknown, label: string): ReactElementLike | null {
  let found: ReactElementLike | null = null
  visit(node, (entry) => {
    if (entry.type === DropdownMenuItem && JSON.stringify(entry.props.children).includes(label)) {
      found = entry
    }
  })
  return found
}

describe('FileExplorerToolbar', () => {
  it('zips the whole project from the overflow menu when the project can zip', () => {
    const context = {
      target: { kind: 'environment' as const, environmentId: 'env-1' },
      worktreeId: 'wt-1',
      worktreePath: '/tmp/orca'
    }
    const item = findMenuItemByLabel(
      makeToolbar({ workspaceId: 'wt-1', runtimeEnvironmentId: 'env-1' }),
      'Download as zip'
    )
    const onSelect = item?.props.onSelect
    if (typeof onSelect !== 'function') {
      throw new Error('Download as zip has no handler')
    }
    onSelect()
    expect(downloadFolderAsZip).toHaveBeenCalledWith({
      context,
      folderPath: '/tmp/orca',
      folderName: 'orca'
    })
    expect(
      findMenuItemByLabel(
        makeToolbar({ workspaceId: 'wt-1', runtimeEnvironmentId: 'env-1', ownerUnresolved: true }),
        'Download as zip'
      )
    ).toBeNull()
  })

  it('fires the refresh action from the icon button', () => {
    const onRefresh = vi.fn()
    const element = makeToolbar({ refresh: makeRefreshState({ handleRefresh: onRefresh }) })

    const button = findRefreshButton(element)
    ;(button.props.onClick as () => void)()

    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(button.props.disabled).toBe(false)
    expect(button.props['aria-disabled']).toBe(false)
    expect(hasIcon(button, RefreshCw)).toBe(true)
    expect(hasIcon(button, Loader2)).toBe(false)
  })

  it('shows the repo name in a truncated label', () => {
    const repoName = 'really-long-repo-name-that-should-not-push-refresh-offscreen'
    const element = makeToolbar({ repoName })

    const label = findRepoNameLabel(element, repoName)

    expect(label.props.children).toBe(repoName)
    expect(label.props.className).toContain('truncate')
    expect(label.props.className).toContain('min-w-0')
  })

  it('disables the refresh button and shows a spinner while refreshing', () => {
    const element = makeToolbar({
      refresh: makeRefreshState({ isRefreshing: true, showRefreshSpinner: true })
    })

    const button = findRefreshButton(element)

    expect(button.props.disabled).toBe(true)
    expect(button.props['aria-disabled']).toBe(true)
    expect(hasIcon(button, Loader2)).toBe(true)
    expect(hasIcon(button, RefreshCw)).toBe(false)
  })

  it('keeps disabled refresh clicks from firing', () => {
    const onRefresh = vi.fn()
    const preventDefault = vi.fn()
    const element = makeToolbar({
      canRefresh: false,
      refresh: makeRefreshState({ handleRefresh: onRefresh })
    })

    const button = findRefreshButton(element)
    ;(button.props.onClick as (event: { preventDefault: () => void }) => void)({ preventDefault })

    expect(button.props.disabled).toBe(false)
    expect(button.props['aria-disabled']).toBe(true)
    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('fires the collapse all action from the icon button', () => {
    const onCollapseAll = vi.fn()
    const element = makeToolbar({
      canCollapseAll: true,
      onCollapseAll
    })

    const button = findCollapseAllButton(element)
    ;(button.props.onClick as () => void)()

    expect(onCollapseAll).toHaveBeenCalledTimes(1)
    expect(button.props.disabled).toBeUndefined()
    expect(button.props['aria-disabled']).toBe(false)
    expect(hasIcon(button, ListCollapse)).toBe(true)
  })

  it('disables collapse all when no directories are expanded', () => {
    const element = makeToolbar({ canCollapseAll: false })

    const button = findCollapseAllButton(element)

    expect(button.props.disabled).toBeUndefined()
    expect(button.props['aria-disabled']).toBe(true)
    expect(button.props.className).toContain('opacity-50')
    expect(button.props.className).toContain('cursor-not-allowed')
    expect(hasIcon(button, ListCollapse)).toBe(true)
  })

  it('keeps disabled collapse all clicks from firing', () => {
    const onCollapseAll = vi.fn()
    const preventDefault = vi.fn()
    const element = makeToolbar({ canCollapseAll: false, onCollapseAll })

    const button = findCollapseAllButton(element)
    ;(button.props.onClick as (event: { preventDefault: () => void }) => void)({ preventDefault })

    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(onCollapseAll).not.toHaveBeenCalled()
  })

  it('puts the git ignored visibility toggle in the overflow menu', () => {
    const onToggleGitIgnoredFiles = vi.fn()
    const element = makeToolbar({ onToggleGitIgnoredFiles })

    const button = findMoreActionsButton(element)
    const menuItem = findGitIgnoredMenuItem(element)
    ;(menuItem.props.onCheckedChange as () => void)()

    expect(onToggleGitIgnoredFiles).toHaveBeenCalledTimes(1)
    expect(hasIcon(button, Ellipsis)).toBe(true)
    expect(menuItem.props.checked).toBe(true)
  })

  it('puts the dotfile visibility toggle in the overflow menu', () => {
    const onToggleDotfiles = vi.fn()
    const element = makeToolbar({ onToggleDotfiles, showDotfiles: false })

    const menuItem = findDotfilesMenuItem(element)
    ;(menuItem.props.onCheckedChange as () => void)()

    expect(onToggleDotfiles).toHaveBeenCalledTimes(1)
    expect(menuItem.props.checked).toBe(false)
  })

  it('adds open-in launchers to the overflow menu', () => {
    const element = makeToolbar({ connectionId: 'ssh-1' })

    const openInItems = findOpenInMenuItems(element)
    expect(openInItems.props.worktreePath).toBe('/tmp/orca')
    expect(openInItems.props.connectionId).toBe('ssh-1')
    expect(openInItems.props.labelPrefix).toBe('Open in ')
  })

  it('passes the managed target owner to folder open-in launchers', () => {
    const element = makeToolbar({ runtimeEnvironmentId: 'env-2', showGitIgnoredFilesToggle: false })

    expect(findOpenInMenuItems(element).props.runtimeEnvironmentId).toBe('env-2')
    expect(findOpenInMenuItems(element).props.connectionId).toBeNull()
  })

  it('keeps the overflow menu as the last toolbar button', () => {
    const element = makeToolbar()

    expect(getToolbarButtonLabels(element)).toEqual([
      'Collapse all',
      'Refresh explorer',
      'More explorer actions'
    ])
  })

  it('keeps open-in actions but hides the git ignored toggle for non-git folders', () => {
    const element = makeToolbar({ showGitIgnoredFilesToggle: false })

    expect(queryMoreActionsButton(element)).not.toBeNull()
    expect(queryGitIgnoredMenuItem(element)).toBeNull()
    expect(findOpenInMenuItems(element).props.labelPrefix).toBe('Open in ')
  })
})
