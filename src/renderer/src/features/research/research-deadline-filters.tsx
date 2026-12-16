import { translate } from '@/i18n/i18n'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  CONFERENCE_TOPICS,
  type ConferenceTopic
} from '../../../../shared/research/conference-topics'
import type { ConferenceSeriesSummary } from './research-deadline-progress'

export type ConferenceFilters = {
  tier: 'all' | 'top'
  topic: ConferenceTopic | 'all'
}

export const DEFAULT_CONFERENCE_FILTERS: ConferenceFilters = { tier: 'all', topic: 'all' }

export function matchesConferenceFilters(
  item: { topTier: boolean; topic: ConferenceTopic | null },
  filters: ConferenceFilters
): boolean {
  return (
    (filters.tier === 'all' || item.topTier) &&
    (filters.topic === 'all' || item.topic === filters.topic)
  )
}

/** A topic's name in the UI language; the shared list only carries the English one. */
export function conferenceTopicLabel(topic: ConferenceTopic): string {
  switch (topic) {
    case 'ml':
      return translate('research.deadlinesPage.topic.ml', 'Machine learning')
    case 'cv':
      return translate('research.deadlinesPage.topic.cv', 'Computer vision')
    case 'nlp':
      return translate('research.deadlinesPage.topic.nlp', 'NLP & LLMs')
    case 'speech':
      return translate('research.deadlinesPage.topic.speech', 'Speech & audio')
    case 'robotics':
      return translate('research.deadlinesPage.topic.robotics', 'Robotics')
    case 'ai':
      return translate('research.deadlinesPage.topic.ai', 'AI & agents')
    case 'data':
      return translate('research.deadlinesPage.topic.data', 'Data, IR & DB')
    case 'graphics':
      return translate('research.deadlinesPage.topic.graphics', 'Graphics & media')
    case 'hci':
      return translate('research.deadlinesPage.topic.hci', 'HCI')
    case 'systems':
      return translate('research.deadlinesPage.topic.systems', 'Systems & networks')
    case 'security':
      return translate('research.deadlinesPage.topic.security', 'Security')
    case 'se':
      return translate('research.deadlinesPage.topic.se', 'SE & PL')
    case 'theory':
      return translate('research.deadlinesPage.topic.theory', 'Theory')
    case 'other':
      return translate('research.deadlinesPage.topic.other', 'Interdisciplinary')
  }
}

export type ConferenceGroup = { key: string; label: string; summaries: ConferenceSeriesSummary[] }

/** Tracked conferences first, then the rest clustered by topic in a fixed order. */
export function groupConferenceSummaries(
  summaries: ConferenceSeriesSummary[],
  tracked: ReadonlySet<string>
): ConferenceGroup[] {
  const groups: ConferenceGroup[] = [
    {
      key: 'tracked',
      label: translate('research.deadlinesPage.filters.tracked', 'Tracked'),
      summaries: summaries.filter((summary) => tracked.has(summary.series))
    },
    ...CONFERENCE_TOPICS.map((topic) => ({
      key: topic.key,
      label: conferenceTopicLabel(topic.key),
      summaries: summaries.filter(
        (summary) => summary.topic === topic.key && !tracked.has(summary.series)
      )
    }))
  ]
  return groups.filter((group) => group.summaries.length > 0)
}

function isTopic(value: string): value is ConferenceTopic {
  return CONFERENCE_TOPICS.some((topic) => topic.key === value)
}

export function ResearchDeadlineFilterBar({
  filters,
  onChange
}: {
  filters: ConferenceFilters
  onChange: (filters: ConferenceFilters) => void
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-2">
      <ToggleGroup
        type="single"
        variant="outline"
        size="xs"
        value={filters.tier}
        onValueChange={(value) =>
          value && onChange({ ...filters, tier: value === 'top' ? 'top' : 'all' })
        }
        aria-label={translate('research.deadlinesPage.filters.tier', 'Conference tier')}
      >
        <ToggleGroupItem value="all">
          {translate('research.deadlinesPage.filters.allTiers', 'All tiers')}
        </ToggleGroupItem>
        <ToggleGroupItem value="top" title="CCF A or CORE A*">
          {translate('research.deadlinesPage.filters.topTier', 'Top tier')}
        </ToggleGroupItem>
      </ToggleGroup>
      <Select
        value={filters.topic}
        onValueChange={(value) => onChange({ ...filters, topic: isTopic(value) ? value : 'all' })}
      >
        <SelectTrigger
          size="sm"
          className="min-w-0 flex-1"
          aria-label={translate('research.deadlinesPage.filters.topic', 'Topic')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">
            {translate('research.deadlinesPage.filters.allTopics', 'All topics')}
          </SelectItem>
          {CONFERENCE_TOPICS.map((topic) => (
            <SelectItem key={topic.key} value={topic.key}>
              {conferenceTopicLabel(topic.key)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
