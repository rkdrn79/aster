import { useCallback } from 'react'
import { toast } from 'sonner'
import { openPaletteTabInResearch } from '@/features/research/research-palette-open'
import { translate } from '@/i18n/i18n'
import { activateWorkspaceTabPaletteResult } from '@/lib/workspace-tab-palette-activation'
import type { WorkspaceTabPaletteSearchResult } from '@/lib/workspace-tab-palette-search'
import { useAppStore } from '@/store'
import type { WorktreeJumpPaletteLocalState } from './use-worktree-jump-palette-local-state'
import type { WorktreeJumpPaletteStoreState } from './use-worktree-jump-palette-store-state'

type Input = Pick<WorktreeJumpPaletteStoreState, 'closeModal'> &
  Pick<WorktreeJumpPaletteLocalState, 'skipRestoreFocusRef' | 'setSelectedItemId'>

export function useWorktreeJumpPaletteWorkspaceTabSelection({
  closeModal,
  skipRestoreFocusRef,
  setSelectedItemId
}: Input) {
  return useCallback(
    (result: WorkspaceTabPaletteSearchResult) => {
      // Why: a chat, terminal or file picked in the Research layout opens as the hub's chat or
      // panel, not in the hidden Workbench.
      if (
        openPaletteTabInResearch({
          worktreeId: result.worktreeId,
          entityId: result.entityId,
          contentType: result.contentType,
          executionHostId:
            result.executionHostId ??
            useAppStore.getState().getKnownWorktreeById(result.worktreeId)?.hostId
        })
      ) {
        skipRestoreFocusRef.current = true
        closeModal()
        setSelectedItemId('')
        return
      }
      const activation = activateWorkspaceTabPaletteResult(result)
      if (activation.status === 'blocked') {
        return
      }
      if (activation.status === 'failed') {
        toast.error(
          activation.reason === 'missing-worktree'
            ? translate(
                'auto.components.WorktreeJumpPalette.2c38630a01',
                'Workspace no longer exists'
              )
            : translate(
                'auto.components.WorktreeJumpPalette.workspaceTabMissing',
                'Tab no longer exists'
              )
        )
        return
      }
      skipRestoreFocusRef.current = true
      closeModal()
      setSelectedItemId('')
    },
    [closeModal, skipRestoreFocusRef, setSelectedItemId]
  )
}
