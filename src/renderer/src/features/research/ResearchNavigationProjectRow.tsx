import { useEffect } from 'react'
import { create } from 'zustand'
import { PanelLeftClose, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { ResearchHomeProject } from './research-home-projects'
import { ResearchProjectSwitcher, ResearchProjectSwitcherButton } from './ResearchProjectSwitcher'
import { toggleResearchSideSidebar } from './research-side-sidebar'
import { translate } from '@/i18n/i18n'

/** Whether the main window gave this side the keyboard; it alone knows which column has it. */
export const useResearchSideFocus = create<{ focused: boolean }>(() => ({ focused: false }))

/** Follows the main window's word on this side's focus; nothing in a pop-out window. */
export function useFollowResearchSideFocus(sideId: string | null): void {
  useEffect(() => {
    if (!sideId) {
      return
    }
    return window.api.researchWindow.onSideFocused((focused) => {
      useResearchSideFocus.setState({ focused: focused === true })
    })
  }, [sideId])
}

/** The line beside the name of the project whose column has the keyboard. */
export function ResearchColumnFocusMark({ shown }: { shown: boolean }): React.JSX.Element | null {
  return shown ? (
    <span
      aria-hidden
      data-research-column-focus=""
      className="absolute inset-y-1.5 -left-2 w-0.5 rounded-full bg-primary"
    />
  ) : null
}

export function CloseColumnButton({
  label,
  onClose
}: {
  label: string
  onClose: () => void
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label={label} onClick={onClose}>
          <X aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * A side's top rows: where the main column has "Projects", the sidebar's fold and the side's
 * close; then the name with its own switcher (another project replaces this side).
 */
function SideProjectRow({ project }: { project: ResearchHomeProject }): React.JSX.Element {
  const focused = useResearchSideFocus((state) => state.focused)
  return (
    <>
      <div className="flex items-center justify-between">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={translate('research.navigation.showIcons', 'Show sidebar as icons')}
              onClick={toggleResearchSideSidebar}
            >
              <PanelLeftClose aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {translate('research.navigation.showIcons', 'Show sidebar as icons')}
          </TooltipContent>
        </Tooltip>
        <CloseColumnButton
          label={translate('research.tree.closeColumn', 'Close {{name}}', { name: project.name })}
          onClose={() => void window.api.researchWindow.sideCommand({ kind: 'close' })}
        />
      </div>
      <div className="relative flex min-w-0 items-center">
        <ResearchColumnFocusMark shown={focused} />
        <ResearchProjectSwitcher>
          <ResearchProjectSwitcherButton project={project} />
        </ResearchProjectSwitcher>
      </div>
    </>
  )
}

/** A side's project name at the top of its sidebar; the main column names its project in the tree. */
export function ResearchNavigationProjectRow({
  project
}: {
  project: ResearchHomeProject
}): React.JSX.Element {
  return <SideProjectRow project={project} />
}
