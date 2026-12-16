import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react'
import type { LucideIcon } from 'lucide-react'
import { create } from 'zustand'
import type { ResearchPanelKind } from './research-panel-dock-layout'

/** Set while a page renders inside a hub panel, so it drops its own agent column and header. */
export type ResearchPanelHost = {
  panelId: string
  kind: ResearchPanelKind
  target: string | null
  revision: number
  /** The panel is the shown tab of its column. */
  visible: boolean
  /**
   * The dock tab bar's slot for this panel's own controls, while it is the shown tab. Pages put
   * their header actions there instead of stacking a header row above their content.
   */
  toolbar: HTMLElement | null
}

export const ResearchPanelHostContext = createContext<ResearchPanelHost | null>(null)

export function useResearchPanelHost(): ResearchPanelHost | null {
  return useContext(ResearchPanelHostContext)
}

/** What each open panel shows right now, e.g. `figure "encoder"`, for the agent's context. */
export const useResearchPanelSubjects = create<{ subjects: Readonly<Record<string, string>> }>(
  () => ({ subjects: {} })
)

export function setResearchPanelSubject(panelId: string, subject: string | null): void {
  useResearchPanelSubjects.setState((state) => {
    if ((state.subjects[panelId] ?? null) === subject) {
      return state
    }
    const subjects = { ...state.subjects }
    if (subject) {
      subjects[panelId] = subject
    } else {
      delete subjects[panelId]
    }
    return { subjects }
  })
}

/** A page inside a panel names what it shows; outside a panel this does nothing. */
export function usePublishResearchPanelSubject(subject: string | null): void {
  const panelId = useResearchPanelHost()?.panelId ?? null
  useEffect(() => {
    if (!panelId) {
      return
    }
    setResearchPanelSubject(panelId, subject)
  }, [panelId, subject])
  useEffect(() => {
    if (!panelId) {
      return
    }
    return () => setResearchPanelSubject(panelId, null)
  }, [panelId])
}

/** A secondary action a panel lists in its dock tab's "⋯" menu instead of a row of its own. */
export type ResearchPanelMenuItem = {
  id: string
  label: string
  icon?: LucideIcon
  disabled?: boolean
  /** The key combination that does the same, shown at the end of the row. */
  shortcut?: string
  /** A rule above the row, to group it with the ones below. */
  separatorBefore?: boolean
  onSelect: () => void
}

type PanelChrome = {
  /** What the panel's header said beside its title (a file path, a count), for the tab's tooltip. */
  contexts: Readonly<Partial<Record<string, string>>>
  /** Reads the panel's menu items when its "⋯" menu opens. */
  menus: Readonly<Partial<Record<string, () => readonly ResearchPanelMenuItem[]>>>
}

export const useResearchPanelChrome = create<PanelChrome>(() => ({ contexts: {}, menus: {} }))

/** A copy of `entries` with `id` set to `value`, or without it for null; the same object if unchanged. */
function withEntry<T>(
  entries: Readonly<Partial<Record<string, T>>>,
  id: string,
  value: T | null
): Readonly<Partial<Record<string, T>>> {
  if ((entries[id] ?? null) === value) {
    return entries
  }
  const next = { ...entries }
  if (value === null) {
    delete next[id]
  } else {
    next[id] = value
  }
  return next
}

function setPanelContext(panelId: string, context: string | null): void {
  useResearchPanelChrome.setState((state) => ({
    contexts: withEntry(state.contexts, panelId, context)
  }))
}

function setPanelMenu(
  panelId: string,
  menu: (() => readonly ResearchPanelMenuItem[]) | null
): void {
  useResearchPanelChrome.setState((state) => ({ menus: withEntry(state.menus, panelId, menu) }))
}

/** A page inside a panel names its file or count once; the tab shows it on hover and in its menu. */
export function usePublishResearchPanelContext(context: string | null): void {
  const panelId = useResearchPanelHost()?.panelId ?? null
  useEffect(() => {
    if (!panelId) {
      return
    }
    setPanelContext(panelId, context)
  }, [panelId, context])
  useEffect(() => {
    if (!panelId) {
      return
    }
    return () => setPanelContext(panelId, null)
  }, [panelId])
}

/**
 * A page inside a panel lists its secondary actions in the tab's "⋯" menu. The menu reads the
 * latest items each time it opens, so their labels and handlers never go stale.
 */
export function useResearchPanelMenuItems(items: readonly ResearchPanelMenuItem[]): void {
  const panelId = useResearchPanelHost()?.panelId ?? null
  const latest = useRef(items)
  useLayoutEffect(() => {
    latest.current = items
  })
  useEffect(() => {
    if (!panelId) {
      return
    }
    setPanelMenu(panelId, () => latest.current)
    return () => setPanelMenu(panelId, null)
  }, [panelId])
}
