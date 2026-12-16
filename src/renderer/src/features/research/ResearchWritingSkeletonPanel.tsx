import { useState } from 'react'
import { translate } from '@/i18n/i18n'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import {
  WRITING_SKELETON_SECTIONS,
  type WritingSkeleton,
  type WritingSkeletonSection
} from '../../../../shared/research/research-writing-results'
import { ResearchWritingSkeletonCard } from './ResearchWritingSkeletonCard'
import {
  buildWritingMessageContext,
  buildWritingSkeletonConfirmedPrompt
} from './research-writing-agent-prompts'
import { sendWritingPrompt, writingPromptContext } from './research-writing-agent-requests'
import { researchErrorText } from './research-error-text'
import { skeletonToShow } from './research-writing-skeleton-card'
import { researchRecords } from './research-host-record-routes'
import type { ResearchWritingSkeletonsState } from './use-research-writing-skeletons'

function skeletonSection(value: string): WritingSkeletonSection | null {
  return WRITING_SKELETON_SECTIONS.find((section) => section === value) ?? null
}

/** Hidden until the file changes again: a newer draft asks for confirmation anew. */
function hideKey(skeleton: WritingSkeleton): string {
  return `${skeleton.path}@${skeleton.updatedAt ?? ''}@${skeleton.status}`
}

/**
 * The skeleton card above the Writing chat: the latest draft waiting for the person, or the one
 * they just confirmed as a one-line row. Confirming tells the Writing agent to draft.
 */
export function ResearchWritingSkeletonPanel({
  experiment,
  skeletons
}: {
  experiment: ExperimentRecord
  skeletons: ResearchWritingSkeletonsState
}): React.JSX.Element | null {
  const [pinned, setPinned] = useState<string | null>(null)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const shown = skeletonToShow(skeletons.skeletons, pinned)
  if (!skeletons.available || !shown || hidden.has(hideKey(shown))) {
    return null
  }
  const section = skeletonSection(shown.section)
  const workspacePath = experiment.workspacePath

  async function save(lines: Record<string, string> | null): Promise<string | null> {
    if (!lines || !section) {
      return null
    }
    try {
      await researchRecords.writing.skeletonSet(experiment, { workspacePath, section, lines })
      await skeletons.refresh()
      return null
    } catch (cause) {
      return researchErrorText(cause)
    }
  }

  async function confirm(lines: Record<string, string> | null): Promise<string | null> {
    if (!section) {
      return translate(
        'research.writing.skeleton.cannotConfirm',
        'This window cannot confirm skeletons; reload Aster.'
      )
    }
    const failure = await save(lines)
    if (failure) {
      return failure
    }
    try {
      const confirmed = await researchRecords.writing.skeletonConfirm(experiment, {
        workspacePath,
        section
      })
      setPinned(confirmed.path)
      await skeletons.refresh()
      const context = writingPromptContext(experiment)
      const sent = await sendWritingPrompt(
        experiment,
        buildWritingSkeletonConfirmedPrompt(context, confirmed),
        buildWritingMessageContext(context).key
      )
      return sent
        ? translate(
            'research.writing.skeleton.notTold',
            'Confirmed, but the Writing agent was not told: {{reason}}',
            { reason: sent }
          )
        : null
    } catch (cause) {
      return researchErrorText(cause)
    }
  }

  return (
    <div className="scrollbar-sleek max-h-[45vh] shrink-0 overflow-auto px-3 pt-3">
      <ResearchWritingSkeletonCard
        // Why the status: a new draft after a confirmation opens the card again.
        key={`${shown.path}:${shown.status}`}
        skeleton={shown}
        onSave={save}
        onConfirm={confirm}
        onDismiss={() => {
          setHidden((current) => new Set([...current, hideKey(shown)]))
          setPinned(null)
        }}
      />
    </div>
  )
}
