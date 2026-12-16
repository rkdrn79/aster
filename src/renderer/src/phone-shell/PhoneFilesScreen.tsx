import { Suspense, useEffect } from 'react'
import { FolderOpen } from 'lucide-react'
import { lazyWithRetry as lazy } from '@/lib/lazy-with-retry'
import { useAppStore } from '@/store'
import { activateAndRevealWorkspace } from '@/lib/worktree-activation'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { ResearchHomeWorkspace } from '@/features/research/research-home-projects'
import { PhoneEmptyState } from './PhoneListLayout'
import { usePhoneNavigation } from './phone-navigation-store'
import { PhonePapersList } from './PhonePapersList'
import { usePhoneFileOpenFollow } from './use-phone-file-open-follow'
import { phoneWorkspaceLabel, usePhoneProjects } from './use-phone-projects'
import { translate } from '@/i18n/i18n'

const FileExplorer = lazy(() => import('@/components/right-sidebar/FileExplorer'))

// Why the overrides: the track's 4 px padding left each tab 36 px high, short of a finger. A tab
// now spans the track's whole height (44 px, over the padding) while the highlight keeps its 36 px
// look, drawn 4 px in from the track's edges (`data-segment-inset`, motion.css), so the touch target
// grows and the control does not.
const TOUCH_TABS_LIST = 'w-full group-data-[orientation=horizontal]/tabs:h-11 [--segment-inset:4px]'
const TOUCH_TABS_TRIGGER = '-my-1 h-11'

function openWorkspace(workspace: Pick<ResearchHomeWorkspace, 'id' | 'executionHostId'>): void {
  activateAndRevealWorkspace(
    workspace.id,
    workspace.executionHostId ? { executionHostId: workspace.executionHostId } : undefined
  )
}

/** The active workspace's files through the desktop explorer, and its project's papers. */
export function PhoneFilesScreen(): React.JSX.Element {
  const { projects, byWorkspaceId } = usePhoneProjects()
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  const view = usePhoneNavigation((state) => state.filesView)
  const setView = usePhoneNavigation((state) => state.setFilesView)
  usePhoneFileOpenFollow()
  const active = activeWorktreeId ? byWorkspaceId.get(activeWorktreeId) : undefined
  const fallback = projects[0]?.workspaces[0]

  useEffect(() => {
    // Why: the explorer follows the active workspace, so start in the most recent one.
    if (!activeWorktreeId && fallback) {
      openWorkspace(fallback)
    }
  }, [activeWorktreeId, fallback])

  if (!fallback) {
    return (
      <PhoneEmptyState
        icon={FolderOpen}
        title={translate('web.phone.files.noProjects', 'No projects on this host')}
      >
        {translate('web.phone.files.noProjectsHint', 'Add a project on Home to browse its files.')}
      </PhoneEmptyState>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 pt-3 pb-1">
        <Select
          value={active?.workspace.id ?? ''}
          onValueChange={(id) => {
            const entry = byWorkspaceId.get(id)
            if (entry) {
              openWorkspace(entry.workspace)
            }
          }}
        >
          <SelectTrigger
            className="min-w-0 flex-1 data-[size=default]:h-11"
            aria-label={translate('web.phone.files.workspace', 'Workspace')}
          >
            <SelectValue placeholder={translate('web.phone.files.choose', 'Choose a workspace')} />
          </SelectTrigger>
          <SelectContent>
            {projects.flatMap((project) =>
              project.workspaces.map((workspace) => (
                <SelectItem key={workspace.id} value={workspace.id}>
                  {phoneWorkspaceLabel({ project, workspace })}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
        <Tabs
          className="w-44 shrink-0"
          value={view}
          onValueChange={(next) => setView(next === 'papers' ? 'papers' : 'files')}
        >
          <TabsList className={TOUCH_TABS_LIST} data-segment-inset="">
            <TabsTrigger value="files" className={TOUCH_TABS_TRIGGER}>
              {translate('web.phone.files.tabFiles', 'Files')}
            </TabsTrigger>
            <TabsTrigger value="papers" className={TOUCH_TABS_TRIGGER}>
              {translate('web.phone.files.tabPapers', 'Papers')}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {!active ? (
        <PhoneEmptyState
          icon={FolderOpen}
          title={translate('web.phone.files.choose', 'Choose a workspace')}
        />
      ) : view === 'papers' ? (
        <PhonePapersList worktreeId={active.workspace.id} worktreePath={active.workspace.path} />
      ) : (
        // Why the row overrides: the explorer measures each row, so 44px touch rows stay virtualized.
        <div
          className="relative flex min-h-0 flex-1 flex-col [&_input]:min-h-11 [&_[data-file-explorer-row]]:min-h-11 [&_[data-file-explorer-row]]:gap-2 [&_[data-file-explorer-row]]:text-[15px] [&_[data-file-explorer-row]_svg]:size-4"
          data-phone-file-explorer=""
        >
          <Suspense fallback={null}>
            <FileExplorer />
          </Suspense>
        </div>
      )}
    </div>
  )
}
