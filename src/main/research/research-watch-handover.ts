/** What a chat that took over a closed chat's watches is told first, once. */

import type { ResearchWatch, ResearchWatchHandover } from '../../shared/research/research-run-watch'

/** The first lines of the wake-up a chat gets when it takes over from a closed one. */
export function researchWatchHandoverText(handover: ResearchWatchHandover): string {
  const chat = handover.fromChat ? `the chat “${handover.fromChat}”` : 'a closed chat'
  const lines = [
    `[Aster] This chat took over the watches of ${chat} (session ${handover.fromSessionId}), whose tab was closed. They now wake you.`
  ]
  lines.push(
    handover.lastMessage
      ? `Its last message, so you know what it promised:\n> ${handover.lastMessage}`
      : 'Its last message could not be read; ask the person what it was doing if this is unclear.'
  )
  return lines.join('\n')
}

/** The wake-up text with the handover line first, when one of its watches carries one. */
export function withResearchWatchHandover(
  text: string,
  watches: readonly Pick<ResearchWatch, 'handover'>[]
): string {
  const handover = watches.find((watch) => watch.handover)?.handover
  return handover ? `${researchWatchHandoverText(handover)}\n\n${text}` : text
}
