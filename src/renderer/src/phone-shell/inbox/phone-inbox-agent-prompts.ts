import type { ResearchUnbackedNumbers } from '../../../../shared/research/research-harness-results'
import { texNumberText } from '@/features/research/research-claims-summary'

// What the agent is told when the person answers with "ask the agent". Always English, like the
// desktop's: the agent reads it, so it does not follow the UI language. None of it is agent text
// echoed back; a reply is composed from the record's own fields.

type UnbackedNumber = ResearchUnbackedNumbers['unbacked'][number]

/** The same request the in-chat card sends for numbers in the paper that no claim backs. */
export function unbackedAskPrompt(numbers: readonly UnbackedNumber[]): string {
  return [
    'These result numbers in the paper have no claim backing them:',
    ...numbers
      .slice(0, 20)
      .map(
        (item) =>
          `- ${item.file}:${item.line}  ${texNumberText(item.text)}  ${texNumberText(item.context)}`
      ),
    'For each one that is a result, record a claim tied to the Run that produced it. Tell me which numbers are not results.'
  ].join('\n')
}

/** Asks the agent what it is stuck on after a hook notice (a repeated failing step or a block). */
export function escalationReplyPrompt(rule: string | null): string {
  return [
    `[Aster] A hook stopped you${rule ? ` (${rule})` : ''}: you repeated a failing step or hit a blocked one.`,
    'Tell me in a few lines what you are stuck on, what you already tried, and what you need from me to continue.'
  ].join(' ')
}
