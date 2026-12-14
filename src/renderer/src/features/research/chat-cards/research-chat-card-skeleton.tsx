import { useMemo } from 'react'
import { translate } from '@/i18n/i18n'
import {
  WRITING_SKELETON_SECTIONS,
  type WritingSkeleton,
  type WritingSkeletonSection
} from '../../../../../shared/research/research-writing-results'
import { ResearchWritingSkeletonCard } from '../ResearchWritingSkeletonCard'
import { researchErrorText } from '../research-error-text'
import { buildWritingSkeletonConfirmedPrompt } from '../research-writing-agent-prompts'
import { writingPromptContext } from '../research-writing-agent-requests'
import { skeletonTitle } from '../research-writing-skeleton-card'
import { useResearchRecords } from '../research-records-store'
import { researchRecords } from '../research-host-record-routes'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import { sendToThisChat } from './research-chat-card-send'
import { useResearchChatCardStore } from './research-chat-card-store'
import type { ResearchChatCardChat, ResearchChatCardProps } from './research-chat-card-types'

function skeletonSection(value: string): WritingSkeletonSection | null {
  return WRITING_SKELETON_SECTIONS.find((section) => section === value) ?? null
}

/** Saves the person's edits to the skeleton file, as the Writing page does. */
export async function saveChatSkeleton(
  chat: Pick<ResearchChatCardChat, 'hostId' | 'workspaceId' | 'workspacePath'>,
  skeleton: WritingSkeleton,
  lines: Record<string, string> | null
): Promise<string | null> {
  const section = skeletonSection(skeleton.section)
  if (!lines || !section) {
    return null
  }
  try {
    await researchRecords.writing.skeletonSet(chat, {
      workspacePath: chat.workspacePath,
      section,
      lines
    })
    useResearchChatCardStore.getState().refreshSources()
    return null
  } catch (cause) {
    return researchErrorText(cause)
  }
}

/**
 * The five lines of a section the Writing agent proposed, with the page's own card: edit them,
 * then confirm, and only then does the agent draft. Confirming tells this chat's agent to draft.
 */
export function ResearchChatSkeletonCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'skeleton'>): React.JSX.Element {
  const { skeleton } = card.data
  const records = useResearchRecords((state) => state.document)
  const context = useMemo(() => {
    const record = records?.experiments.find(
      (experiment) =>
        experiment.workspaceId === chat.workspaceId &&
        experiment.hostId === chat.hostId &&
        experiment.manuscript
    )
    return record
      ? writingPromptContext(record)
      : { projectPath: chat.workspacePath, manuscriptPath: null }
  }, [records, chat.workspaceId, chat.hostId, chat.workspacePath])
  const title = skeletonTitle(skeleton)

  async function confirm(lines: Record<string, string> | null): Promise<string | null> {
    const section = skeletonSection(skeleton.section)
    if (!section) {
      return translate(
        'research.chatCards.skeleton.cannotConfirm',
        'This window cannot confirm skeletons; reload Aster'
      )
    }
    const saved = await saveChatSkeleton(chat, skeleton, lines)
    if (saved) {
      return saved
    }
    try {
      const confirmed = await researchRecords.writing.skeletonConfirm(chat, {
        workspacePath: chat.workspacePath,
        section
      })
      const told = await sendToThisChat(
        chat,
        buildWritingSkeletonConfirmedPrompt(context, confirmed)
      )
      decided(
        told
          ? translate(
              'research.chatCards.skeleton.confirmedUntold',
              'Confirmed the {{title}}; the agent was not told: {{reason}}',
              { title: title.toLowerCase(), reason: told }
            )
          : translate('research.chatCards.skeleton.confirmed', 'Confirmed the {{title}}', {
              title: title.toLowerCase()
            })
      )
      return null
    } catch (cause) {
      return researchErrorText(cause)
    }
  }

  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.skeleton.label', 'Writing skeleton')}
      at={card.at}
    >
      <ResearchWritingSkeletonCard
        skeleton={skeleton}
        onSave={(lines) => saveChatSkeleton(chat, skeleton, lines)}
        onConfirm={confirm}
        onDismiss={() =>
          decided(
            translate('research.chatCards.skeleton.hidden', 'Hid the {{title}} for now', {
              title: title.toLowerCase()
            })
          )
        }
      />
    </ResearchChatCardFrame>
  )
}
