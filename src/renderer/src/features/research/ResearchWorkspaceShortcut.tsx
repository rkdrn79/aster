import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'
import { translate } from '@/i18n/i18n'
import { Check, ChevronsUpDown, FolderOpen, GitBranchPlus, Search } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useAppStore } from '@/store'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import { enterResearchWorkspace, selectResearchInsideProject } from './research-navigation'
import { useResearchActiveProject } from './research-home-projects'
import { canCreateResearchWorktree, openResearchNewWorktree } from './research-new-worktree'
import { useRemoteHostLabel } from './research-host-label'
import { researchWindowSideId } from './research-window-surface'
import { ResearchProjectMonogram } from './ResearchProjectMonogram'
import { ResearchSettingsButton } from './ResearchSettingsButton'

/**
 * The sidebar's footer: the open project's workspaces, and the gear that opens Settings. A
 * project side keeps only the workspaces, since Settings is the main window's.
 */
export function ResearchWorkspaceShortcut(): React.JSX.Element | null {
  // Why: the footer and gear are made with translate(), so a language change must redraw them.
  useTranslation()
  const insideProject = useAppStore(selectResearchInsideProject)
  const inSide = researchWindowSideId() !== null
  if (inSide && !insideProject) {
    return null
  }
  return (
    <div className="mt-auto flex shrink-0 items-center gap-1 p-2">
      {insideProject ? <ResearchWorkspaceSwitcher /> : <span className="flex-1" />}
      {inSide ? null : <ResearchSettingsButton />}
    </div>
  )
}

/** The open project's workspaces; other projects are one step back, on the home screen. */
function ResearchWorkspaceSwitcher(): React.JSX.Element {
  const context = useAppStore(useShallow(selectResearchWorkspaceContext))
  const { project, workspace } = useResearchActiveProject()
  const canCreateWorktree = useAppStore((state) => canCreateResearchWorktree(state, workspace))
  const remoteHost = useRemoteHostLabel(context.hostId)
  const name = context.workspaceName ?? translate('research.workspace.choose', 'Choose workspace')
  const projectName = project?.name ?? name
  // Why the project first: the switcher sits under every project's rows, so it says whose
  // workspace it is; the workspace, its host and its siblings follow on the second line.
  const count = project?.workspaces.length ?? 0
  const detail = [
    name,
    remoteHost,
    count > 1
      ? translate('research.workspace.count', '{{count}} workspaces', {
          count,
          defaultValue_one: '{{count}} workspace'
        })
      : null
  ]
    .filter(Boolean)
    .join(' · ')
  const tooltip = [context.workspacePath, workspace?.branch ? `Branch ${workspace.branch}` : null]
    .filter(Boolean)
    .join('\n')

  return (
    <div className="min-w-0 flex-1">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors duration-(--duration-fast) ease-out-quint hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent"
            aria-label={translate(
              'research.workspace.label',
              'Workspace: {{workspace}} in {{project}}',
              {
                workspace: name,
                project: projectName
              }
            )}
            title={tooltip || undefined}
          >
            {project ? (
              <ResearchProjectMonogram name={project.name} color={project.badgeColor} />
            ) : (
              <FolderOpen className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{projectName}</span>
              <span className="block truncate text-2xs text-muted-foreground">{detail}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-64 max-w-[calc(100vw-1rem)]">
          <DropdownMenuLabel>
            {translate('research.workspace.menuTitle', 'Workspaces in {{project}}', {
              project: projectName
            })}
          </DropdownMenuLabel>
          {(project?.workspaces ?? []).map((entry) => (
            <DropdownMenuItem
              key={entry.id}
              onSelect={() => {
                if (entry.id !== workspace?.id) {
                  enterResearchWorkspace(entry)
                }
              }}
            >
              <Check
                className={entry.id === workspace?.id ? 'size-4' : 'size-4 invisible'}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              {entry.branch && entry.branch !== entry.name ? (
                <span className="max-w-24 truncate text-xs text-muted-foreground">
                  {entry.branch}
                </span>
              ) : null}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {/* Why not in a side: making a copy is the main window's dialog. */}
          {researchWindowSideId() ? null : (
            <DropdownMenuItem
              disabled={!canCreateWorktree}
              onSelect={() => {
                if (workspace) {
                  openResearchNewWorktree(workspace)
                }
              }}
            >
              <GitBranchPlus aria-hidden />
              {translate('research.workspace.newCopy', 'New isolated copy…')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => useAppStore.getState().openModal('worktree-palette')}>
            <Search aria-hidden />
            {translate('research.workspace.searchAll', 'Search all workspaces…')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
