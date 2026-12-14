import type { GlobalSettings } from './global-settings-types'

/** What Enter does with a message typed while the agent works: `steer` hands it to the running turn
 *  where the agent takes one (else it waits as a queued card), `queue` holds it as a card that goes
 *  when the turn ends. Either way the other is one modifier key away. */
export type NativeChatFollowUpMode = 'steer' | 'queue'

/** Absent, or anything but an explicit `queue`, steers: the retired `nativeChatQueueFollowUps` was
 *  saved on for every profile, so no saved choice of queueing can be told from its default. */
export function nativeChatFollowUpMode(
  settings: Pick<GlobalSettings, 'nativeChatFollowUpMode'> | null | undefined
): NativeChatFollowUpMode {
  return settings?.nativeChatFollowUpMode === 'queue' ? 'queue' : 'steer'
}
