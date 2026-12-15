import { useMemo } from 'react'
import { SegmentIndicator, useSegmentIndicator } from '@/components/ui/segment-indicator'
import { translate } from '@/i18n/i18n'
import type { RebuttalReviewer } from '../../../../research-harness/research-rebuttal-model.mjs'
import { useResearchRecords } from './research-records-store'
import { ResearchRebuttalAgentPane } from './ResearchRebuttalAgentPane'
import { ResearchRebuttalDebatePane } from './ResearchRebuttalDebatePane'
import { ResearchRebuttalReviewPane } from './ResearchRebuttalReviewPane'
import type { RebuttalAgentRequest } from './research-rebuttal-agent-prompts'
import type { RebuttalAgentScope } from './research-rebuttal-agent-session'
import { reviewerAgentSessionId } from './research-rebuttal-reviewer-session'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import type { RebuttalActions } from './use-research-rebuttal-actions'

export type RebuttalSideTab = 'review' | 'debate' | 'author'

type Props = {
  scope: RebuttalAgentScope
  snapshot: RebuttalSnapshot
  /** Null on the General and Finish views, where Review and Debate have no reviewer. */
  reviewer: RebuttalReviewer | null
  readOnly: boolean
  tab: RebuttalSideTab
  onTabChange: (tab: RebuttalSideTab) => void
  actions: RebuttalActions
  onRequest: (request: RebuttalAgentRequest) => Promise<string | null>
}

/** The review as written, this reviewer's simulated agent, and the author-side agent. */
export function ResearchRebuttalSidePanel({
  scope,
  snapshot,
  reviewer,
  readOnly,
  tab,
  onTabChange,
  actions,
  onRequest
}: Props): React.JSX.Element {
  const slug = snapshot.bundle.meta.slug
  const reviewers = snapshot.bundle.meta.reviewers
  const records = useResearchRecords((state) => state.document)
  const reviewerId = reviewer?.id ?? null
  // Why every started chat stays mounted: each keeps its composer and scroll while another shows.
  const started = useMemo(
    () =>
      reviewers.filter(
        (entry) => entry.id === reviewerId || reviewerAgentSessionId(records, scope, slug, entry.id)
      ),
    [reviewers, reviewerId, records, scope, slug]
  )
  const activeTab: RebuttalSideTab = tab === 'author' || reviewer ? tab : 'author'
  const setTabs = useSegmentIndicator<HTMLDivElement>('[data-state="active"]', true)
  const tabs: { id: RebuttalSideTab; label: string; disabled?: boolean }[] = [
    ...(reviewer
      ? [{ id: 'review' as const, label: translate('research.rebuttal.side.review', 'Review') }]
      : []),
    ...(reviewer
      ? [
          {
            id: 'debate' as const,
            label: translate('research.rebuttal.turn.simulatedReviewer', 'Simulated {{reviewer}}', {
              reviewer: reviewer.id
            })
          }
        ]
      : []),
    { id: 'author', label: translate('research.rebuttal.turn.authorAgent', 'Rebuttal agent') }
  ]
  return (
    <section
      aria-label={translate('research.rebuttal.side.ariaLabel', 'Rebuttal side panel')}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <div className="flex shrink-0 px-3 pt-3 pb-2">
        <div
          ref={setTabs}
          role="tablist"
          aria-label={translate('research.rebuttal.side.tabsAria', 'Side panel views')}
          className="group/side-tabs relative flex min-w-0 items-center gap-0.5 rounded-full bg-muted p-0.5"
        >
          <SegmentIndicator />
          {tabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={activeTab === entry.id}
              data-state={activeTab === entry.id ? 'active' : 'inactive'}
              className="relative inline-flex h-6 min-w-0 items-center rounded-full px-3 text-xs font-medium text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-[state=active]:bg-raised data-[state=active]:text-foreground data-[state=active]:shadow-raised group-data-[segment-indicator]/side-tabs:data-[state=active]:bg-transparent group-data-[segment-indicator]/side-tabs:data-[state=active]:shadow-none"
              onClick={() => onTabChange(entry.id)}
            >
              <span className="truncate">{entry.label}</span>
            </button>
          ))}
        </div>
      </div>
      {reviewer && activeTab === 'review' ? (
        <ResearchRebuttalReviewPane
          snapshot={snapshot}
          reviewer={reviewer}
          readOnly={readOnly}
          actions={actions}
        />
      ) : null}
      {started.map((entry) => (
        <ResearchRebuttalDebatePane
          key={entry.id}
          scope={scope}
          snapshot={snapshot}
          reviewerId={entry.id}
          visible={activeTab === 'debate' && entry.id === reviewerId}
          actions={actions}
        />
      ))}
      <ResearchRebuttalAgentPane
        scope={scope}
        visible={activeTab === 'author'}
        onRequest={onRequest}
      />
    </section>
  )
}
