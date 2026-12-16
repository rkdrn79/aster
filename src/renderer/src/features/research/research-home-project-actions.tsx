import { useState } from 'react'
import { toast } from 'sonner'
import {
  AppWindow,
  ChartLine,
  Columns2,
  Copy,
  FolderOpen,
  FolderTree,
  Palette,
  Pencil,
  SquareTerminal,
  Trash2,
  MessageSquare
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { ProjectGroupNameDialog } from '@/components/sidebar/ProjectGroupNameDialog'
import { blockRemovalForUnsavedFiles } from '@/components/sidebar/removal-unsaved-files'
import { isRevealOrEditorOpenBlocked } from '@/lib/local-path-open-guard'
import { getRevealInFileManagerLabel, revealInFileManager } from '@/lib/reveal-in-file-manager'
import { useAppStore } from '@/store'
import {
  canOpenResearchPageWindows,
  openResearchProjectInNewWindow
} from './research-page-window-open'
import { REPO_COLORS } from '../../../../shared/constants'
import { getRepoExecutionHostId } from '../../../../shared/execution-host'
import { getFolderWorkspaceHostId } from '../../../../shared/folder-workspace-execution-host'
import { getProjectGroupSubtreeIds } from '../../../../shared/project-groups'
import { PRODUCT_NAME } from '../../../../shared/product-brand'
import { normalizeRepoBadgeColor } from '../../../../shared/repo-badge-color'
import type { ResearchHomeProject } from './research-home-projects'
import { catalogOwnsHost } from '@/store/slices/project-group-owner-routing'
import type { WorktreePurgeTarget } from '@/store/slices/worktree-helpers'
import { folderWorkspaceKey } from '../../../../shared/workspace-scope'
import { enterResearchWorkspace, openResearchView } from './research-navigation'
import { openResearchPanel } from './research-panel-dock-store'
import { createResearchShellTerminal } from './research-terminal-launch'
import { translate } from '@/i18n/i18n'
import { startResearchAdoptInBackground } from './research-adopt-conversation'
import { canOpenResearchSides, openResearchProjectBeside } from './research-split-open'

// Index-aligned with REPO_COLORS, which names them only in comments.
const COLOR_NAMES = ['Gray', 'Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Purple', 'Pink']

function colorName(index: number, color: string): string {
  const name = COLOR_NAMES[index]
  return name ? translate(`research.projectMenu.colors.${name.toLowerCase()}`, name) : color
}

/** The project folder's path on its host, for "Copy path" (a server project copies the server path). */
async function copyProjectPath(path: string): Promise<void> {
  try {
    await window.api.ui.writeClipboardText(path)
    toast.success(translate('research.projectMenu.pathCopied', 'Path copied'), {
      description: path
    })
  } catch {
    toast.error(translate('research.projectMenu.copyFailed', "Couldn't copy the path"))
  }
}

/** Opens the project's hub with a fresh terminal beside its chat, started in the background. */
function openTerminalHere(project: ResearchHomeProject): void {
  const [primary] = project.workspaces
  enterResearchWorkspace(primary)
  if (useAppStore.getState().activeWorktreeId !== primary.id) {
    return
  }
  const tabId = createResearchShellTerminal(primary.id)
  openResearchPanel({ kind: 'terminal', target: tabId }, { projectKey: project.key })
  openResearchView('research-hub')
}

async function saveProjectIdentity(
  project: ResearchHomeProject,
  updates: { name?: string; color?: string }
): Promise<void> {
  const [primary] = project.workspaces
  const state = useAppStore.getState()
  const repo = state.repos.find((entry) => entry.id === primary.repoId)
  const saved = project.projectGroupId
    ? await state.updateProjectGroup(project.projectGroupId, {
        ...(updates.name ? { name: updates.name } : {}),
        ...(updates.color ? { color: updates.color } : {})
      })
    : await state.updateRepo(
        primary.repoId,
        {
          ...(updates.name ? { displayName: updates.name } : {}),
          ...(updates.color ? { badgeColor: updates.color } : {})
        },
        repo ? { hostId: getRepoExecutionHostId(repo) } : undefined
      )
  if (!saved) {
    toast.error(
      updates.name
        ? translate('research.projectMenu.renameFailed', 'Project was not renamed')
        : translate('research.projectMenu.colorFailed', 'Project color was not changed')
    )
  }
}

/** The rename dialog state a card owns; menu items only ask for it to open. */
export function useResearchProjectRename(project: ResearchHomeProject): {
  open: () => void
  dialog: React.JSX.Element
} {
  const [renaming, setRenaming] = useState(false)
  return {
    open: () => setRenaming(true),
    dialog: (
      <ProjectGroupNameDialog
        open={renaming}
        title={translate('research.projectMenu.renameTitle', 'Rename project')}
        description={translate(
          'research.projectMenu.renameDescription',
          'The name {{product}} shows for this project. Its folder is not renamed.',
          { product: PRODUCT_NAME }
        )}
        initialName={project.name}
        confirmLabel={translate('research.projectMenu.renameConfirm', 'Rename')}
        fieldLabel={translate('research.projectMenu.projectName', 'Project name')}
        onOpenChange={setRenaming}
        onSubmit={async (name) => {
          await saveProjectIdentity(project, { name })
          setRenaming(false)
        }}
      />
    )
  }
}

function folderProjectRemovalTargets(project: ResearchHomeProject): WorktreePurgeTarget[] {
  const groupId = project.projectGroupId
  const hostId = project.workspaces[0]?.executionHostId
  if (!groupId || !hostId) {
    return []
  }
  const state = useAppStore.getState()
  const ownerGroups = state.projectGroups.filter((group) =>
    catalogOwnsHost(hostId, getRepoExecutionHostId(group))
  )
  const groupIds = getProjectGroupSubtreeIds(ownerGroups, groupId)
  return state.folderWorkspaces
    .filter(
      (workspace) =>
        groupIds.has(workspace.projectGroupId) &&
        catalogOwnsHost(hostId, getFolderWorkspaceHostId(workspace, state.projectGroups))
    )
    .map((workspace) => ({
      id: folderWorkspaceKey(workspace.id),
      hostId: getFolderWorkspaceHostId(workspace, state.projectGroups)
    }))
}

/** Folder projects are project groups, not repos; removing the group forgets its folder workspaces. */
export function useResearchFolderProjectRemoval(project: ResearchHomeProject): {
  open: () => void
  dialog: React.JSX.Element
} {
  const [open, setOpen] = useState(false)
  const [removing, setRemoving] = useState(false)
  const groupId = project.projectGroupId
  const hostId = project.workspaces[0]?.executionHostId

  return {
    open: () => setOpen(true),
    dialog: (
      <Dialog open={open} onOpenChange={(nextOpen) => !removing && setOpen(nextOpen)}>
        <DialogContent surface="security" className="max-w-sm sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>
              {translate('research.projectMenu.removeTitle', 'Remove project from {{product}}?', {
                product: PRODUCT_NAME
              })}
            </DialogTitle>
            <DialogDescription>
              {translate(
                'research.projectMenu.removeDescription',
                '{{name}} and its folder workspaces will leave the {{product}} list. Files stay on their host. Conversations and open tabs for those workspaces may close. Git projects inside this group remain listed separately.',
                { name: project.name, product: PRODUCT_NAME }
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={removing} onClick={() => setOpen(false)}>
              {translate('research.projectMenu.cancel', 'Cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={removing}
              onClick={() => {
                if (!groupId || !hostId) {
                  toast.error(
                    translate('research.projectMenu.hostUnavailable', 'Project host is unavailable')
                  )
                  return
                }
                const targets = folderProjectRemovalTargets(project)
                if (blockRemovalForUnsavedFiles(useAppStore.getState, targets, project.name)) {
                  return
                }
                setRemoving(true)
                void useAppStore
                  .getState()
                  .deleteProjectGroup(groupId, { hostId })
                  .then((removed) => {
                    if (removed) {
                      setOpen(false)
                    } else {
                      toast.error(
                        translate(
                          'research.projectMenu.removeFailed',
                          'Project could not be removed from {{product}}',
                          { product: PRODUCT_NAME }
                        )
                      )
                    }
                  })
                  .finally(() => setRemoving(false))
              }}
            >
              {removing
                ? translate('research.projectMenu.removing', 'Removing…')
                : translate('research.projectMenu.removeConfirm', 'Remove from {{product}}', {
                    product: PRODUCT_NAME
                  })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }
}

/** Shared by the card's "⋯" button and its right-click menu. */
export function ResearchProjectMenuItems({
  project,
  onRename,
  onSlack,
  onWandb,
  onRemoveFolderProject
}: {
  project: ResearchHomeProject
  onRename: () => void
  onSlack: () => void
  onWandb: () => void
  onRemoveFolderProject: () => void
}): React.JSX.Element {
  const [primary] = project.workspaces
  const owner = primary.executionHostId ?? 'unresolved'
  const selectedColor = normalizeRepoBadgeColor(project.badgeColor)
  const repo = useAppStore((state) =>
    project.projectGroupId
      ? undefined
      : state.repos.find(
          (entry) =>
            entry.id === primary.repoId && getRepoExecutionHostId(entry) === primary.executionHostId
        )
  )
  return (
    <>
      <DropdownMenuItem onSelect={onRename}>
        <Pencil aria-hidden />
        {translate('research.projectMenu.rename', 'Rename…')}
      </DropdownMenuItem>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Palette aria-hidden />
          {translate('research.projectMenu.color', 'Color')}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup
            value={selectedColor ?? ''}
            onValueChange={(color) => void saveProjectIdentity(project, { color })}
          >
            {REPO_COLORS.map((color, index) => (
              <DropdownMenuRadioItem key={color} value={color}>
                <span className="size-3 rounded-full" style={{ backgroundColor: color }} />
                {colorName(index, color)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSeparator />
      {canOpenResearchSides() ? (
        <DropdownMenuItem onSelect={() => openResearchProjectBeside(primary)}>
          <Columns2 aria-hidden />
          {translate('research.projectMenu.openBeside', 'Open to the side')}
        </DropdownMenuItem>
      ) : null}
      {canOpenResearchPageWindows() ? (
        <DropdownMenuItem onSelect={() => openResearchProjectInNewWindow(primary)}>
          <AppWindow aria-hidden />
          {translate('research.projectMenu.openInWindow', 'Open in new window')}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuItem
        disabled={isRevealOrEditorOpenBlocked(owner)}
        onSelect={() => void revealInFileManager(primary.path, owner)}
      >
        <FolderOpen aria-hidden />
        {getRevealInFileManagerLabel()}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void copyProjectPath(primary.path)}>
        <Copy aria-hidden />
        {translate('research.projectMenu.copyPath', 'Copy path')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => openTerminalHere(project)}>
        <SquareTerminal aria-hidden />
        {translate('research.projectMenu.openTerminal', 'Open terminal here')}
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() =>
          void startResearchAdoptInBackground({
            workspaceId: primary.id,
            hostId: primary.executionHostId,
            workspaceName: primary.name,
            projectName: project.name
          })
        }
      >
        <FolderTree aria-hidden />
        {translate('research.navigation.adopt', 'Organize with agent in background')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onSlack}>
        <MessageSquare aria-hidden />
        {translate('research.projectMenu.slack', 'Slack connection…')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onWandb}>
        <ChartLine aria-hidden />
        {translate('research.projectMenu.wandb', 'W&B…')}
      </DropdownMenuItem>
      {repo || project.projectGroupId ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              if (repo) {
                useAppStore.getState().openModal('confirm-remove-folder', {
                  repoId: repo.id,
                  displayName: project.name,
                  hostId: getRepoExecutionHostId(repo)
                })
              } else {
                onRemoveFolderProject()
              }
            }}
          >
            <Trash2 aria-hidden />
            {translate('research.projectMenu.remove', 'Remove from {{product}}…', {
              product: PRODUCT_NAME
            })}
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  )
}
