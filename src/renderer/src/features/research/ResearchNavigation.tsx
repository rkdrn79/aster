import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import { useResearchActiveProject } from './research-home-projects'
import { ResearchComputeProjectDot } from './ResearchComputeProjectDot'
import { ResearchNavigationProjectRow } from './ResearchNavigationProjectRow'
import { ResearchOptionsMenu } from './ResearchOptionsMenu'
import { ResearchSidebarTree } from './ResearchSidebarTree'
import { researchWindowSideId } from './research-window-surface'

/**
 * The left sidebar: every project as a tree, with Home, Deadlines and Compute above it. A project
 * side shows only its own project (its name and switcher on top), since a side is pinned to one.
 */
export function ResearchNavigation(): React.JSX.Element {
  useTranslation()
  const inSide = researchWindowSideId() !== null
  const { project } = useResearchActiveProject()
  return (
    <nav
      aria-label={translate('research.navigation.label', 'Research navigation')}
      className="scrollbar-sleek min-h-0 flex-1 space-y-3 overflow-y-auto p-3"
    >
      {inSide ? (
        <div className="space-y-1">
          {project ? (
            <ResearchNavigationProjectRow project={project} />
          ) : (
            <div className="flex items-center gap-2 px-2 text-worktree-sidebar-foreground">
              <ResearchComputeProjectDot color={null} />
              <span className="min-w-0 flex-1 truncate text-base font-medium">
                {translate('research.navigation.project', 'Project')}
              </span>
              <ResearchOptionsMenu />
            </div>
          )}
        </div>
      ) : null}
      <ResearchSidebarTree pinned={inSide} />
    </nav>
  )
}
