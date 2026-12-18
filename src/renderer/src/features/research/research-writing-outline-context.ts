import { asterContextBlock } from '../../../../shared/aster-context-block'
import {
  isResearchWritingOutlineCheckOn,
  type ResearchWritingOutlineGlobalSettings
} from '../../../../shared/research/research-writing-outline-check'
import { outlineGuideLine } from './research-writing-agent-guide'

export const WRITING_OUTLINE_CONTEXT_LABEL = 'writing outline check'

/**
 * The person's message with the outline setting attached, when Settings, Research asks to check
 * the outline before every draft. Left alone when the setting is off (the agent drafts right
 * away by default, so there is nothing to say), for a slash command, and for an empty message.
 * This is the same route the open panels take: the message carries it to a chat on any host.
 */
export function withWritingOutlineContext(
  text: string,
  settings: ResearchWritingOutlineGlobalSettings | null | undefined
): string {
  if (!isResearchWritingOutlineCheckOn(settings) || !text.trim() || text.startsWith('/')) {
    return text
  }
  return `${text}\n\n${asterContextBlock({
    label: WRITING_OUTLINE_CONTEXT_LABEL,
    body: outlineGuideLine(true)
  })}`
}
