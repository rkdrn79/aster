// "Show Experiments": one switch in Settings, Research. On (the default), the sidebar, the + Panel
// menu and ⌘K offer Experiments. Off, they don't, and nothing in the app reads Runs to keep them
// current. Agents still record and launch Runs through the CLI either way.

export type ResearchExperimentsShownGlobalSettings = {
  /** Absent means on. */
  researchShowExperiments?: boolean
}

/** Saved settings from any version: only an explicit false hides Experiments. */
export function isResearchExperimentsShown(
  settings: ResearchExperimentsShownGlobalSettings | null | undefined
): boolean {
  return settings?.researchShowExperiments !== false
}
