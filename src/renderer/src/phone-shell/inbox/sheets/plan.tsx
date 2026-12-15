import { ClipboardCheck, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { switchActivePairedHost, listPairedHosts } from '@/web/web-paired-hosts'
import {
  researchPlanListSchema,
  researchPlanOverviewSchema,
  type ResearchPlanOverview,
  type ResearchPlanSummary
} from '../../../../../shared/research/research-plans'
import { usePhoneNavigation } from '../../phone-navigation-store'
import type { PhoneInboxEntry } from '../phone-inbox-model'
import type { PhoneInboxHostApi } from '../phone-inbox-host-api'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import { usePhoneInboxSheet } from '../phone-inbox-sheet-store'
import { PhoneInboxActions, PhoneInboxField, PhoneInboxRecordState } from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'
import { workspaceSelector } from './phone-inbox-sheet-records'

type InboxPlan = { plan: ResearchPlanSummary; overview: ResearchPlanOverview | null }

async function loadInboxPlan(
  api: PhoneInboxHostApi,
  entry: PhoneInboxEntry
): Promise<InboxPlan | null> {
  const { item } = entry
  if (item.kind !== 'plan') {
    return null
  }
  const worktree = workspaceSelector(entry)
  const list = researchPlanListSchema.parse(
    await api.call<unknown>(entry.hostId, 'researchPlans.list', { worktree })
  )
  const plan = list.plans.find((candidate) => candidate.id === item.ref.plan)
  if (!plan) {
    return null
  }
  // Why optional: the summary is enough to decide where to review; the overview only adds a line.
  const overview = await api
    .call<unknown>(entry.hostId, 'researchPlans.overview', { worktree, plan: plan.id })
    .then((answer) => researchPlanOverviewSchema.safeParse(answer).data ?? null)
    .catch(() => null)
  return { plan, overview }
}

function planStatusLabel(status: ResearchPlanSummary['status']): string {
  switch (status) {
    case 'draft':
      return translate('web.phoneInbox.plan.status.draft', 'draft')
    case 'submitted':
      return translate('web.phoneInbox.plan.status.submitted', 'waiting for approval')
    case 'approved':
      return translate('web.phoneInbox.plan.status.approved', 'approved')
    case 'closed':
      return translate('web.phoneInbox.plan.status.closed', 'closed')
  }
}

function isActiveHost(hostId: string): boolean {
  return listPairedHosts().some((host) => host.id === hostId && host.active)
}

/**
 * A plan the agent submitted. Approving it is a review of cells, budget and cuts, which the Plan
 * screen already does; the sheet says what waits and takes the person there, or to the server
 * the plan is on. The plan is bound by the revision the person was told about.
 */
export function PhoneInboxPlanSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadInboxPlan, api)
  if (record.status !== 'ready' || entry.item.kind !== 'plan') {
    return <PhoneInboxRecordState record={record} />
  }
  const { plan, overview } = record.data
  const listed = entry.item.ref.revision
  const active = isActiveHost(entry.hostId)
  const changed = plan.revision !== listed
  const cells = overview?.cells.length ?? null
  const fails = overview?.summary.fail ?? 0
  const warns = overview?.summary.warn ?? 0

  const review = (): void => {
    if (active) {
      usePhoneNavigation.getState().push({
        kind: 'plan',
        worktreeId: entry.item.worktreeId,
        plan: plan.id,
        title: plan.title,
        subtitle: entry.item.projectName || undefined
      })
      usePhoneInboxSheet.getState().close()
      return
    }
    switchActivePairedHost(entry.hostId, () => window.location.reload())
  }

  return (
    <>
      <PhoneInboxField label={translate('web.phoneInbox.plan.plan', 'Plan')}>
        <span className="tabular-nums">
          {translate('web.phoneInbox.plan.revision', '{{title}} · revision {{revision}}', {
            title: plan.title,
            revision: plan.revision
          })}
        </span>
      </PhoneInboxField>
      <PhoneInboxField label={translate('web.phoneInbox.plan.state', 'State')}>
        {planStatusLabel(plan.status)}
      </PhoneInboxField>
      {cells !== null ? (
        <PhoneInboxField label={translate('web.phoneInbox.plan.checks', 'What is in it')}>
          <span className="tabular-nums">
            {translate('web.phoneInbox.plan.cells', '{{count}} cells', {
              count: cells,
              defaultValue_one: '{{count}} cell'
            })}
            {fails + warns > 0
              ? ` · ${translate('web.phoneInbox.plan.findings', '{{fail}} failed checks, {{warn}} warnings', { fail: fails, warn: warns })}`
              : ''}
          </span>
        </PhoneInboxField>
      ) : null}
      {changed ? (
        <div
          role="alert"
          data-phone-inbox-stale=""
          className="space-y-3 rounded-lg border border-border bg-muted px-3 py-3"
        >
          <p className="text-[15px] leading-snug font-medium">
            {translate('web.phoneInbox.stale', 'This changed since you opened it')}
          </p>
          <p className="text-[13px] leading-snug text-muted-foreground">
            {translate(
              'web.phoneInbox.plan.staleHint',
              'The plan has a newer revision than the one that was listed. Reload to read it.'
            )}
          </p>
          <Button className="h-11 w-full" variant="outline" onClick={() => void decision.reload()}>
            <RefreshCw aria-hidden />
            {translate('web.phoneInbox.reload', 'Reload')}
          </Button>
        </div>
      ) : plan.status !== 'submitted' ? (
        <p role="status" className="text-[13px] leading-snug text-muted-foreground">
          {translate('web.phoneInbox.plan.decided', 'This plan is {{state}} now.', {
            state: planStatusLabel(plan.status)
          })}
        </p>
      ) : (
        <PhoneInboxActions>
          <Button variant="default" onClick={review}>
            <ClipboardCheck aria-hidden />
            {active
              ? translate('web.phoneInbox.plan.review', 'Review plan')
              : translate('web.phoneInbox.plan.switch', 'Switch to {{server}} to review', {
                  server: entry.hostName
                })}
          </Button>
        </PhoneInboxActions>
      )}
    </>
  )
}
