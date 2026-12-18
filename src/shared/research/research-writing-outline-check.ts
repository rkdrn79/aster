// "Check the outline with me before drafting": one switch in Settings, Research. Off (the default),
// the Writing agent drafts right away and checks an outline only for a section the person asks
// about ("check with me first"). On, it shows its five-line outline and waits for a yes before it
// drafts any of the five sections that have one. The desktop reads it when it builds a prompt, so
// the choice travels with the message to a chat on any host.

export type ResearchWritingOutlineGlobalSettings = {
  /** Absent means off. */
  researchWritingOutlineCheck?: boolean
}

/** Saved settings from any version: only an explicit true turns the check on. */
export function isResearchWritingOutlineCheckOn(
  settings: ResearchWritingOutlineGlobalSettings | null | undefined
): boolean {
  return settings?.researchWritingOutlineCheck === true
}
