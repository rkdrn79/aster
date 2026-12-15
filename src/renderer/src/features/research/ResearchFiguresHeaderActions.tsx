import { useCallback, useEffect, useState } from 'react'
import { Maximize2, Minimize2, PanelLeft, PanelRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { toggleFiguresFocus, toggleFiguresSidePanel } from './research-figures-layout-mode'
import { ResearchToolbarIconButton } from './ResearchPanelToolbar'

const PANEL_LIST_KEY = 'aster.research-figures-panel-list.v1'

/** Whether the figure list shows in a hub panel; it starts folded so the canvas gets the room. */
export function usePanelFigureList(): [boolean, () => void] {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(PANEL_LIST_KEY) === 'open'
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(PANEL_LIST_KEY, open ? 'open' : 'closed')
    } catch {
      // Why: without storage the choice still holds for this session.
    }
  }, [open])
  const toggle = useCallback(() => setOpen((current) => !current), [])
  return [open, toggle]
}

/**
 * The Figures header's actions. In a hub panel they sit in the dock tab bar: the figure list and
 * New figure (the tab bar's own Focus fills the hub). On the page: Focus and the agent panel.
 */
export function ResearchFiguresHeaderActions({
  inPanel,
  listOpen,
  onToggleList,
  onNew,
  focus,
  sideVisible
}: {
  inPanel: boolean
  listOpen: boolean
  onToggleList: () => void
  onNew: () => void
  focus: boolean
  sideVisible: boolean
}): React.JSX.Element {
  if (inPanel) {
    return (
      <>
        <ResearchToolbarIconButton
          icon={PanelLeft}
          label={
            listOpen
              ? translate('research.figures.listHide', 'Hide figure list')
              : translate('research.figures.listShow', 'Show figure list')
          }
          pressed={listOpen}
          onClick={onToggleList}
        />
        <ResearchToolbarIconButton
          icon={Plus}
          label={translate('research.figures.new', 'New figure')}
          onClick={onNew}
        />
      </>
    )
  }
  return (
    <>
      <Button
        size="xs"
        variant={focus ? 'secondary' : 'ghost'}
        aria-pressed={focus}
        aria-label="Focus mode"
        title="Focus mode (⌘.)"
        onClick={toggleFiguresFocus}
      >
        {focus ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}{' '}
        {translate('research.figures.focus', 'Focus')}
      </Button>
      <Button
        size="xs"
        variant={sideVisible ? 'secondary' : 'ghost'}
        aria-pressed={sideVisible}
        aria-label="Agent panel"
        title="Agent, parts and history (⌘\)"
        onClick={toggleFiguresSidePanel}
      >
        <PanelRight aria-hidden /> Agent
      </Button>
    </>
  )
}
