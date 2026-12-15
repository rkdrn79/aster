import { useCallback, useEffect, useState } from 'react'
import { Maximize2, Minimize2, PanelLeft, PanelRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { toggleFiguresFocus, toggleFiguresSidePanel } from './research-figures-layout-mode'
import { useResearchPanelHost } from './research-panel-host'
import { ResearchToolbarIconButton } from './ResearchPanelToolbar'

const PANEL_LIST_KEY = 'aster.research-figures-panel-list.v1'

export type PanelFigureList = {
  /** The list sits beside the canvas; it starts folded so the canvas gets the room. */
  open: boolean
  toggle: () => void
  /**
   * The panel shows the list alone, at full width, as its first screen: a panel is too narrow for
   * list and canvas together. A link that names a figure skips it, and so does picking one.
   */
  browsing: boolean
  /** A figure was picked from the full-width list: it makes way for the canvas and folds. */
  finishBrowsing: () => void
}

/** The figure list in a hub panel; `hasFigures` false leaves the first-run screen in front. */
export function usePanelFigureList(hasFigures: boolean): PanelFigureList {
  const host = useResearchPanelHost()
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(PANEL_LIST_KEY) === 'open'
    } catch {
      return false
    }
  })
  const [listFirst, setListFirst] = useState(host !== null && host.target === null)
  const target = host?.target ?? null
  const revision = host?.revision ?? 0
  useEffect(() => {
    if (target) {
      setListFirst(false)
    }
  }, [target, revision])
  useEffect(() => {
    try {
      localStorage.setItem(PANEL_LIST_KEY, open ? 'open' : 'closed')
    } catch {
      // Why: without storage the choice still holds for this session.
    }
  }, [open])
  const toggle = useCallback(() => setOpen((current) => !current), [])
  const browsing = host !== null && listFirst && hasFigures
  const finishBrowsing = useCallback(() => {
    if (listFirst) {
      setListFirst(false)
      setOpen(false)
    }
  }, [listFirst])
  return { open, toggle, browsing, finishBrowsing }
}

/**
 * The Figures header's actions. In a hub panel they sit in the dock tab bar: the figure list and
 * New figure (the tab bar's own Focus fills the hub). On the page: Focus and the agent panel.
 */
export function ResearchFiguresHeaderActions({
  inPanel,
  hasList,
  listOpen,
  onToggleList,
  onNew,
  focus,
  sideVisible
}: {
  inPanel: boolean
  /** There is a list to fold beside the canvas: figures exist and the list is not already the whole panel. */
  hasList: boolean
  listOpen: boolean
  onToggleList: () => void
  onNew: () => void
  focus: boolean
  sideVisible: boolean
}): React.JSX.Element {
  if (inPanel) {
    return (
      <>
        {hasList ? (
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
        ) : null}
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
