import { translate } from '@/i18n/i18n'
import { appendPaletteListEntries, type PaletteListEntry } from './worktree-jump-palette-model'
import type { WorktreeJumpPaletteSections } from './use-worktree-jump-palette-sections'

/**
 * The Research palette's empty screen, above its recent chats: every project, then the pages of
 * the open one. Researchers jump between projects and pages, not branches, so no workspaces here.
 */
export function pushResearchEmptyEntries(
  entries: PaletteListEntry[],
  sections: WorktreeJumpPaletteSections['paletteSections'],
  expandSection: (sectionKey: string) => void
): void {
  if (sections.visibleResearchProjectItems.length > 0) {
    entries.push({
      id: '__header_research_projects__',
      type: 'section-header',
      label: translate('research.palette.projectsHeader', 'Projects')
    })
    appendPaletteListEntries(entries, sections.visibleResearchProjectItems)
    if (sections.researchProjectOverflowCount > 0) {
      entries.push({
        id: '__hint_research_projects__',
        type: 'hint',
        label: translate('worktreeJumpPalette.renderCapOverflow', '{{value0}} more', {
          value0: sections.researchProjectOverflowCount
        }),
        onSeeMore: () => expandSection('research-projects')
      })
    }
  }
  if (sections.visibleResearchPageItems.length > 0) {
    entries.push({
      id: '__header_research_pages__',
      type: 'section-header',
      label:
        sections.researchPagesOf === 'project'
          ? translate('research.palette.thisProjectHeader', 'This project')
          : translate('research.palette.pagesHeader', 'Pages')
    })
    appendPaletteListEntries(entries, sections.visibleResearchPageItems)
  }
}
