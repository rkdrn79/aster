import { useEffect, useState } from 'react'
import { Eye, FolderInput, FolderTree, MoreHorizontal, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { isUpstreamOnlySettingsSection } from '@/components/settings/upstream-settings-visibility'
import { selectResearchInsideProject } from './research-navigation'
import { startResearchAdoptInBackground } from './research-adopt-conversation'
import { ResearchLayoutMigrateDialog } from './ResearchLayoutMigrateDialog'
import type { MigratedWorkspace } from './research-layout-migration-records'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import { hiddenResearchSpaces, isDefaultResearchOrder } from './research-sidebar-order'
import { resetResearchOrder, showResearchSpaceRow } from './research-sidebar-order-actions'
import { researchProjectItemLabel } from './research-sidebar-tree-labels'
import { useResearchSidebarTreeState } from './research-sidebar-tree-state'
import { RESEARCH_SPACE_ICONS } from './ResearchSidebarTreeRow'

/** The current local project when it still keeps records in the pre-ADR-004 research/ tree. */
function useLegacyLayoutWorkspace(): [MigratedWorkspace | null, () => void] {
  const insideProject = useAppStore(selectResearchInsideProject)
  const hostId = useAppStore((state) => selectResearchWorkspaceContext(state).hostId)
  const workspacePath = useAppStore((state) => selectResearchWorkspaceContext(state).workspacePath)
  const [legacy, setLegacy] = useState<MigratedWorkspace | null>(null)
  useEffect(() => {
    setLegacy(null)
    const readCatalog = window.api.researchProjectLayout?.readCatalog
    if (
      !insideProject ||
      hostId !== 'local' ||
      !workspacePath ||
      typeof readCatalog !== 'function'
    ) {
      return
    }
    let active = true
    readCatalog({ workspacePath })
      .then((catalog) => {
        const version =
          typeof catalog === 'object' && catalog !== null && 'schemaVersion' in catalog
            ? catalog.schemaVersion
            : null
        if (active && version === 1) {
          setLegacy({ hostId, workspacePath })
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [insideProject, hostId, workspacePath])
  return [legacy, () => setLegacy(null)]
}

export function ResearchOptionsMenu({
  openRequest = 0
}: {
  /** Bumped by the Home row's right-click: the same menu opens from the row. */
  openRequest?: number
} = {}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  // Why during render: a new request opens the menu in the same pass, with no stale frame.
  const [handledRequest, setHandledRequest] = useState(openRequest)
  if (openRequest !== handledRequest) {
    setHandledRequest(openRequest)
    setOpen(true)
  }
  const insideProject = useAppStore(selectResearchInsideProject)
  const [legacyWorkspace, clearLegacyWorkspace] = useLegacyLayoutWorkspace()
  const [migrating, setMigrating] = useState<MigratedWorkspace | null>(null)
  const order = useResearchSidebarTreeState((state) => state.order)
  const hiddenSpaces = hiddenResearchSpaces(order)

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={translate('research.navigation.tools', 'More options')}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {insideProject ? (
            <>
              <DropdownMenuItem onSelect={() => void startResearchAdoptInBackground()}>
                <FolderTree aria-hidden />
                {translate('research.navigation.adopt', 'Organize with agent in background')}
              </DropdownMenuItem>
              {legacyWorkspace ? (
                <DropdownMenuItem onSelect={() => setMigrating(legacyWorkspace)}>
                  <FolderInput aria-hidden />
                  {translate('research.navigation.migrateLayout', 'Move records to .aster/…')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
            </>
          ) : null}
          {hiddenSpaces.length > 0 ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Eye aria-hidden />
                {translate('research.order.showHidden', 'Show hidden')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {hiddenSpaces.map((space) => {
                  const Icon = RESEARCH_SPACE_ICONS[space]
                  return (
                    <DropdownMenuItem key={space} onSelect={() => showResearchSpaceRow(space)}>
                      <Icon aria-hidden />
                      {researchProjectItemLabel(space)}
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}
          <DropdownMenuItem disabled={isDefaultResearchOrder(order)} onSelect={resetResearchOrder}>
            <RotateCcw aria-hidden />
            {translate('research.order.reset', 'Reset order')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => useAppStore.getState().openSettingsPage()}>
            {translate('research.navigation.settings', 'Settings')}
          </DropdownMenuItem>
          {isUpstreamOnlySettingsSection('mobile') ? null : (
            <DropdownMenuItem onSelect={() => useAppStore.getState().openMobilePage()}>
              {translate('research.navigation.mobile', 'Mobile')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ResearchLayoutMigrateDialog
        workspace={migrating}
        onClose={() => setMigrating(null)}
        onMigrated={clearLegacyWorkspace}
      />
    </>
  )
}
