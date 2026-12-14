import { createContext, useContext, useEffect } from 'react'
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
