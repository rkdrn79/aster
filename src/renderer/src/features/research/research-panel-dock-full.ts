import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { basename } from '@/lib/path'
import { useAppStore } from '@/store'
import {
  MAX_RESEARCH_PANELS,
  type ResearchPanel,
  type ResearchPanelKind
} from './research-panel-dock-layout'
import { researchPanelLabel } from './research-panel-kinds'

const DOCK_FULL_TOAST_ID = 'research-panel-dock-full'

function editorFileName(panel: ResearchPanel): string {
  const file = useAppStore.getState().openFiles.find((entry) => entry.id === panel.target)
  return basename(file?.relativePath ?? file?.filePath ?? panel.target ?? '')
}

/**
 * The dock is full and every hidden tab that could give way holds unsaved edits, so nothing
 * closes on its own: the person is asked to close the oldest one. `closeBlocked` closes it (the
 * file's own save prompt comes first) and then opens what they asked for.
 */
export function askToMakeRoomInResearchDock(
  blocked: ResearchPanel,
  opening: ResearchPanelKind,
  closeBlocked: () => void
): void {
  const file = editorFileName(blocked)
  const panel = researchPanelLabel(opening)
  toast.message(
    translate('research.panels.full.title', "{{panel}} didn't open: the dock is full", { panel }),
    {
      id: DOCK_FULL_TOAST_ID,
      description: translate(
        'research.panels.full.description',
        'The dock holds {{limit}} panels, and the hidden tabs that would make room have unsaved edits. Close {{file}} to open {{panel}}.',
        { limit: MAX_RESEARCH_PANELS, file, panel }
      ),
      duration: 12_000,
      action: {
        label: translate('research.panels.full.close', 'Close {{file}}…', { file }),
        onClick: closeBlocked
      }
    }
  )
}
