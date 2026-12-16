import { useEffect, useState } from 'react'
import { MessagesSquare } from 'lucide-react'
import {
  openRebuttalProject,
  selectRebuttal,
  useRebuttalAutoRefresh,
  useResearchRebuttal
} from '@/features/research/research-rebuttal-store'
import { rebuttalOwnerKey } from '@/features/research/research-rebuttal-files'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type {
  RebuttalBundle,
  RebuttalCluster,
  RebuttalPoint
} from '../../../research-harness/research-rebuttal-model.mjs'
import { rebuttalCharLimits } from '../../../research-harness/research-rebuttal-venues.mjs'
import { PhoneEmptyState, PhoneScrollBody, PhoneSection, PhoneSectionNote } from './PhoneListLayout'
import { PhoneRebuttalReply } from './PhoneRebuttalReply'
import { usePhoneProjectOwner } from './use-phone-figures'

const GENERAL = 'general'

/** The reply groups that answer `reviewer`'s points, in the order of those points. */
function reviewerGroups(
  bundle: RebuttalBundle,
  reviewer: string
): { cluster: RebuttalCluster; points: RebuttalPoint[] }[] {
  if (reviewer === GENERAL) {
    return bundle.clusters
      .filter((cluster) => cluster.general)
      .map((cluster) => ({ cluster, points: [] }))
  }
  const points = bundle.points.filter((point) => point.reviewer === reviewer)
  const groups: { cluster: RebuttalCluster; points: RebuttalPoint[] }[] = []
  for (const point of points) {
    const cluster = bundle.clusters.find((entry) => entry.points.includes(point.id))
    if (!cluster) {
      continue
    }
    const group = groups.find((entry) => entry.cluster.id === cluster.id)
    if (group) {
      group.points.push(point)
    } else {
      groups.push({ cluster, points: [point] })
    }
  }
  return groups
}

function Chip({
  selected,
  onClick,
  children
}: {
  selected: boolean
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'h-9 shrink-0 rounded-lg border border-border px-3 text-[14px] font-medium active:bg-accent',
        selected && 'border-foreground bg-secondary'
      )}
    >
      {children}
    </button>
  )
}

/** A rebuttal on the phone: each reviewer's points with the draft answers, to accept or edit. */
export function PhoneRebuttalScreen({ worktreeId }: { worktreeId: string }): React.JSX.Element {
  const owner = usePhoneProjectOwner(worktreeId)
  const state = useResearchRebuttal()
  const [reviewer, setReviewer] = useState<string | null>(null)
  useEffect(() => {
    if (owner) {
      void openRebuttalProject(owner)
    }
  }, [owner])
  const mine = owner !== null && state.ownerKey === rebuttalOwnerKey(owner)
  useRebuttalAutoRefresh(owner, mine)
  const snapshot = mine ? state.snapshot : null
  if (!owner || !snapshot) {
    const done = mine && !state.loading
    return (
      <PhoneEmptyState
        icon={MessagesSquare}
        title={
          state.error && mine
            ? translate('web.phone.rebuttal.readFailed', 'Couldn’t read the rebuttal')
            : done
              ? translate('web.phone.rebuttal.none', 'No rebuttal yet')
              : translate('web.phone.rebuttal.reading', 'Reading the rebuttal…')
        }
      >
        {mine
          ? (state.error ??
            (done
              ? translate(
                  'web.phone.rebuttal.noneHint',
                  'Start one in the desktop app from its reviews.'
                )
              : null))
          : null}
      </PhoneEmptyState>
    )
  }
  const { bundle } = snapshot
  const reviewers = bundle.meta.reviewers
  const chosen = reviewer ?? reviewers[0]?.id ?? GENERAL
  const groups = reviewerGroups(bundle, chosen)
  const opening = reviewers.find((entry) => entry.id === chosen)?.opening ?? ''
  const limits = rebuttalCharLimits(bundle.meta)
  const limit = (chosen === GENERAL ? limits.general : limits.reply).limit
  const waiting = snapshot.proposals.filter((proposal) => !proposal.applied).length
  return (
    <PhoneScrollBody>
      {state.rebuttals.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto px-4 pt-4">
          {state.rebuttals.map((entry) => (
            <Chip
              key={entry.slug}
              selected={entry.slug === state.selectedSlug}
              onClick={() => void selectRebuttal(owner, entry.slug)}
            >
              {entry.name}
            </Chip>
          ))}
        </div>
      ) : null}
      <div
        className="flex gap-2 overflow-x-auto px-4 pt-4"
        role="group"
        aria-label={translate('web.phone.rebuttal.reviewers', 'Reviewers')}
      >
        {reviewers.map((entry) => (
          <Chip key={entry.id} selected={entry.id === chosen} onClick={() => setReviewer(entry.id)}>
            {entry.label || entry.id}
          </Chip>
        ))}
        <Chip selected={chosen === GENERAL} onClick={() => setReviewer(GENERAL)}>
          {translate('web.phone.rebuttal.general', 'General')}
        </Chip>
      </div>
      {snapshot.issues.length ? (
        <PhoneSectionNote>
          {translate(
            'web.phone.rebuttal.readOnly',
            'Read-only until these files are fixed: {{issues}}',
            {
              issues: snapshot.issues.join(' ')
            }
          )}
        </PhoneSectionNote>
      ) : null}
      {waiting ? (
        <PhoneSectionNote>
          {translate(
            'web.phone.rebuttal.waiting',
            '{{count}} agent changes wait for review on the desktop.',
            {
              count: waiting,
              defaultValue_one: '{{count}} agent change waits for review on the desktop.'
            }
          )}
        </PhoneSectionNote>
      ) : null}
      {opening ? (
        <PhoneSection label={translate('web.phone.rebuttal.opening', 'Opening')}>
          <p className="px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap">{opening}</p>
        </PhoneSection>
      ) : null}
      <PhoneSection
        label={
          chosen === GENERAL
            ? translate('web.phone.rebuttal.generalResponse', 'General response')
            : translate('web.phone.rebuttal.points', 'Points and answers')
        }
      >
        {groups.length === 0 ? (
          <PhoneSectionNote>
            {chosen === GENERAL
              ? translate('web.phone.rebuttal.noGeneral', 'No general answers yet')
              : translate('web.phone.rebuttal.noPoints', 'No points split from this review yet')}
          </PhoneSectionNote>
        ) : null}
        {groups.map(({ cluster, points }) => (
          <PhoneRebuttalReply
            key={cluster.id}
            owner={owner}
            cluster={cluster}
            points={points}
            limit={limit}
          />
        ))}
      </PhoneSection>
    </PhoneScrollBody>
  )
}
