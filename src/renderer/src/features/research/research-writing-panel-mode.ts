import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useMeasuredWidth } from '@/components/right-sidebar/right-sidebar-measured-width'
import { useResearchPanelHost, type ResearchPanelHost } from './research-panel-host'
import {
  toggleWritingPaneVisibility,
  type WritingPaneIndex,
  type WritingPaneVisibility
} from './research-writing-pane-ratios'
import type { WritingPane } from './ResearchWritingSplitLayout'

function subscribeWideLayout(onChange: () => void): () => void {
  const query = window.matchMedia('(min-width: 1280px)')
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function wideLayoutSnapshot(): boolean {
  return window.matchMedia('(min-width: 1280px)').matches
}

/** The Writing page shows its panes side by side from a 1280 px window. */
export function useWritingWindowWide(): boolean {
  return useSyncExternalStore(subscribeWideLayout, wideLayoutSnapshot, () => false)
}

/** A hub panel shows TeX and PDF side by side from this width; the hub chat is the agent. */
const PANEL_WIDE_PX = 880
const PANEL_PANES: WritingPaneVisibility = [false, true, true]

export type WritingPanelMode = {
  panel: ResearchPanelHost | null
  visiblePanes: WritingPaneVisibility
  wideLayout: boolean
  shownPane: WritingPane
  /** Measures the Writing section while it is a panel; unused on the page. */
  measurePanel: (element: HTMLDivElement | null) => void
  /** Toggles TeX or PDF inside a panel; false on the page, which saves its own choice. */
  togglePanelPane: (index: WritingPaneIndex) => boolean
}

/**
 * Writing inside a hub panel: the agent column stays closed, the panel's own width decides the
 * split, and a link naming a `.tex` file opens it.
 */
export function useWritingPanelMode(
  windowWide: boolean,
  savedPanes: WritingPaneVisibility,
  activePane: WritingPane,
  selectTexFile: (path: string) => void
): WritingPanelMode {
  const panel = useResearchPanelHost()
  const [panelPanes, setPanelPanes] = useState<WritingPaneVisibility>(PANEL_PANES)
  const [panelWidth, setPanelWidth] = useState(0)
  const measurePanel = useMeasuredWidth(
    useCallback((width: number | null) => setPanelWidth(width ?? 0), [])
  )
  const target = panel?.target ?? null
  const revision = panel?.revision ?? 0
  useEffect(() => {
    if (target?.toLowerCase().endsWith('.tex')) {
      selectTexFile(target)
    }
  }, [target, revision, selectTexFile])
  const togglePanelPane = useCallback(
    (index: WritingPaneIndex): boolean => {
      if (!panel) {
        return false
      }
      if (index !== 0) {
        setPanelPanes((current) => toggleWritingPaneVisibility(current, index))
      }
      return true
    },
    [panel]
  )
  return {
    panel,
    visiblePanes: panel ? panelPanes : savedPanes,
    wideLayout: panel ? panelWidth >= PANEL_WIDE_PX : windowWide,
    shownPane: panel && activePane === 'agent' ? 'source' : activePane,
    measurePanel,
    togglePanelPane
  }
}
