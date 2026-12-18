import type { Tab } from '../../../../shared/tab-types'

// Art directors this window started (`research-figure-critic.ts`) are in no host's worker ledger,
// so they are known by the title Aster gives them. Narrow on purpose: only that exact title, never
// a chat the person named or one whose agent named itself.

const DESKTOP_ART_DIRECTOR_PREFIX = 'Art director · '

/** By the name a chat shows, or the name a closed chat was remembered under. */
export function researchChatNameIsDesktopArtDirector(name: string): boolean {
  return name.startsWith(DESKTOP_ART_DIRECTOR_PREFIX)
}

/** By the tab's shown name: the person's rename, then the chat's own title. */
export function researchChatIsDesktopArtDirector(
  tab: Pick<Tab, 'customLabel' | 'aiVaultTitle' | 'label'>
): boolean {
  const name = tab.customLabel?.trim() || tab.aiVaultTitle?.title?.trim() || tab.label
  return typeof name === 'string' && researchChatNameIsDesktopArtDirector(name)
}
