import { ClipboardList, FlaskConical } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { hostUpdateNeededText } from '@/web/web-research-decisions'
import { usePhoneNavigation } from './phone-navigation-store'
import { formatPhoneTimeAgo } from './phone-time-ago'
import {
  phoneDecisionItems,
  phoneDecisionsNeedUpdate,
  usePhoneDecisions,
  usePhoneDecisionsRefresh,
  type PhoneDecisionItem
} from './phone-research-decisions'
import { usePhoneResearchOverviews } from './phone-research-overviews'
import { PhoneRow, PhoneSection, PhoneSectionNote, PhoneStatusPill } from './PhoneListLayout'

const SHOWN = 4

/** Workspaces whose host read found an `.aster/` catalog, so there is something to decide. */
function useCatalogWorkspaces(worktreeIds: readonly string[]): string[] {
  const overviews = usePhoneResearchOverviews((state) => state.byWorktreeId)
  return worktreeIds.filter((id) => {
    const overview = overviews[id]
    return overview?.status === 'ready' && overview.result.catalog.status === 'present'
  })
}

export function usePhoneDecisionItems(worktreeIds: readonly string[]): {
  items: PhoneDecisionItem[]
  updateNeeded: boolean
} {
  const ids = useCatalogWorkspaces(worktreeIds)
  usePhoneDecisionsRefresh(ids)
  const reads = usePhoneDecisions((state) => state.byWorktreeId)
  return {
    items: phoneDecisionItems(reads, ids),
    updateNeeded: phoneDecisionsNeedUpdate(reads, ids)
  }
}

export function openPhoneDecision(item: PhoneDecisionItem, subtitle?: string): void {
  const { push } = usePhoneNavigation.getState()
  if (item.kind === 'plan') {
    push({
      kind: 'plan',
      worktreeId: item.worktreeId,
      plan: item.plan.id,
      title: item.plan.title,
      subtitle
    })
    return
  }
  push({
    kind: 'proposal',
    worktreeId: item.worktreeId,
    experiment: item.proposal.experiment,
    proposal: item.proposal.id,
    title: item.proposal.title,
    subtitle: subtitle ?? item.proposal.experiment
  })
}

export function PhoneDecisionRow({
  item,
  context,
  now
}: {
  item: PhoneDecisionItem
  /** The project or workspace the record belongs to, when the list mixes several. */
  context: string | null
  now: number
}): React.JSX.Element {
  if (item.kind === 'plan') {
    return (
      <PhoneRow
        leading={<ClipboardList className="size-5" aria-hidden />}
        title={item.plan.title}
        subtitle={[
          context,
          translate('web.phone.decisions.planRevision', 'Plan · revision {{revision}}', {
            revision: item.plan.revision
          })
        ]
          .filter(Boolean)
          .join(' · ')}
        trailing={
          <PhoneStatusPill tone="attention">
            {translate('web.phone.decisions.approvePlan', 'Approve plan')}
          </PhoneStatusPill>
        }
        onClick={() => openPhoneDecision(item, context ?? undefined)}
      />
    )
  }
  const { proposal } = item
  return (
    <PhoneRow
      leading={<FlaskConical className="size-5" aria-hidden />}
      title={proposal.title}
      subtitle={[context, proposal.experiment, formatPhoneTimeAgo(Date.parse(proposal.at), now)]
        .filter(Boolean)
        .join(' · ')}
      trailing={
        <PhoneStatusPill tone="attention">
          {translate('web.phone.decisions.proposal', 'Proposal')}
        </PhoneStatusPill>
      }
      onClick={() => openPhoneDecision(item, context ?? undefined)}
    />
  )
}

/** Agent proposals and submitted plans waiting for the person, newest asks last. */
export function PhoneDecisionsSection({
  items,
  updateNeeded,
  contextOf,
  now
}: {
  items: readonly PhoneDecisionItem[]
  updateNeeded: boolean
  contextOf: (worktreeId: string) => string | null
  now: number
}): React.JSX.Element | null {
  if (items.length === 0 && !updateNeeded) {
    return null
  }
  return (
    <PhoneSection
      label={
        items.length
          ? translate('web.phone.decisions.waiting', 'Waiting for your decision')
          : translate('web.phone.decisions.proposalsAndPlans', 'Proposals and plans')
      }
    >
      {items.slice(0, SHOWN).map((item) => (
        <PhoneDecisionRow
          key={`${item.worktreeId}/${item.kind === 'plan' ? item.plan.id : `${item.proposal.experiment}/${item.proposal.id}`}`}
          item={item}
          context={contextOf(item.worktreeId)}
          now={now}
        />
      ))}
      {items.length > SHOWN ? (
        <PhoneSectionNote>
          {translate('web.phone.decisions.more', '{{count}} more in their projects', {
            count: items.length - SHOWN
          })}
        </PhoneSectionNote>
      ) : null}
      {updateNeeded ? (
        <PhoneSectionNote>
          {translate('web.phone.decisions.cantRead', 'They can’t be read here yet. {{hint}}', {
            hint: hostUpdateNeededText()
          })}
        </PhoneSectionNote>
      ) : null}
    </PhoneSection>
  )
}
