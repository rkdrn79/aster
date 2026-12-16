import { useState } from 'react'
import { ClipboardList, FileWarning } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatHours, planApproved } from '@/features/research/research-plan-view-state'
import { cn } from '@/lib/utils'
import { translate } from '@/i18n/i18n'
import { hostUpdateNeededText } from '@/web/web-research-decisions'
import {
  PhoneEmptyState,
  PhoneRow,
  PhoneScrollBody,
  PhoneSection,
  PhoneSectionNote,
  PhoneStatusPill
} from './PhoneListLayout'
import { PhonePlanAsks, PhonePlanCells } from './PhonePlanCells'
import { usePhonePlan, type PhonePlanState } from './use-phone-plan'

/** The person's compute: stated once, then the kept cells are checked against it. */
function ComputeSection({ state }: { state: PhonePlanState }): React.JSX.Element | null {
  const [hours, setHours] = useState('')
  const { totals } = state
  if (!totals) {
    return null
  }
  const over =
    totals.budget.stated &&
    totals.budget.gpuHours !== null &&
    totals.totalGpuHours > totals.budget.gpuHours + 1e-9
  const parsed = Number(hours)
  return (
    <PhoneSection label={translate('web.phone.plan.compute', 'Compute')}>
      <PhoneRow
        title={
          <span className={cn('tabular-nums', over && 'text-destructive')}>
            {translate('web.phone.plan.kept', '{{kept}} of {{total}} GPU-h kept', {
              kept: formatHours(totals.totalGpuHours),
              total: totals.budget.stated ? formatHours(totals.budget.gpuHours) : '?'
            })}
          </span>
        }
        subtitle={
          totals.budget.stated
            ? over
              ? translate('web.phone.plan.over', 'Over your compute: cut more, or state more below')
              : translate('web.phone.plan.fits', 'Fits your compute')
            : translate('web.phone.plan.stateFirst', 'State your compute before approving')
        }
      />
      <div className="flex items-center gap-2 px-4 py-3">
        <Input
          type="number"
          inputMode="decimal"
          min={0}
          value={hours}
          onChange={(event) => setHours(event.target.value)}
          placeholder={
            totals.budget.stated
              ? translate('web.phone.plan.newHours', 'New GPU-hours')
              : translate('web.phone.plan.haveHours', 'GPU-hours you have')
          }
          aria-label={translate('web.phone.plan.computeAria', 'Your compute in GPU-hours')}
          className="h-10 flex-1"
        />
        <Button
          variant="outline"
          className="h-10"
          disabled={state.busy !== null || !hours.trim() || !Number.isFinite(parsed) || parsed < 0}
          onClick={() => void state.stateBudget(parsed).then(() => setHours(''))}
        >
          {state.busy === 'budget'
            ? translate('web.phone.saving', 'Saving…')
            : translate('web.phone.plan.state', 'State')}
        </Button>
      </div>
    </PhoneSection>
  )
}

/** A submitted experiment plan: cut what does not fit, decide the asks, approve the revision. */
export function PhonePlanScreen({
  worktreeId,
  plan
}: {
  worktreeId: string
  plan: string
}): React.JSX.Element {
  const state = usePhonePlan(worktreeId, plan)
  const { overview } = state
  if (state.status === 'update-needed') {
    return (
      <PhoneEmptyState
        icon={FileWarning}
        title={translate('web.phone.updateNeeded', 'Server update needed')}
      >
        {hostUpdateNeededText()}
      </PhoneEmptyState>
    )
  }
  if (!overview) {
    return (
      <PhoneEmptyState
        icon={ClipboardList}
        title={
          state.status === 'loading'
            ? translate('web.phone.plan.reading', 'Reading the plan…')
            : translate('web.phone.plan.readFailed', 'Plan could not be read')
        }
      >
        {state.error}
      </PhoneEmptyState>
    )
  }
  const approvedRevision = planApproved(overview)
  return (
    <PhoneScrollBody>
      <div className="px-8 pt-5">
        <div className="flex items-center gap-2">
          <PhoneStatusPill tone={approvedRevision ? 'success' : 'attention'}>
            {approvedRevision
              ? translate('web.phone.plan.approved', 'Approved')
              : overview.plan.status === 'submitted'
                ? translate('web.phone.plan.waitingYou', 'Waiting for you')
                : translate('web.phone.plan.draft', 'Draft')}
          </PhoneStatusPill>
          <span className="text-[13px] text-muted-foreground">
            {translate('web.phone.plan.revisionRuns', 'Revision {{revision}} · {{count}} runs', {
              revision: overview.plan.revision,
              count: overview.cells.length,
              defaultValue_one: 'Revision {{revision}} · {{count}} run'
            })}
          </span>
        </div>
        {overview.plan.method ? (
          <p className="mt-2 text-[15px] leading-snug">{overview.plan.method}</p>
        ) : null}
      </div>
      <ComputeSection state={state} />
      <PhonePlanAsks
        overview={overview}
        selection={state.selection}
        readOnly={approvedRevision}
        onChange={state.setSelection}
      />
      <PhonePlanCells
        overview={overview}
        selection={state.selection}
        readOnly={approvedRevision}
        onChange={state.setSelection}
      />
      {approvedRevision ? (
        <PhoneSection>
          <PhoneSectionNote>
            {state.approved ??
              translate(
                'web.phone.plan.approvedNote',
                'This revision is approved. Its runs wait for your approval in Needs you.'
              )}
          </PhoneSectionNote>
        </PhoneSection>
      ) : (
        <div className="space-y-2 px-4 pt-5">
          {state.blockers.map((blocker) => (
            <p key={blocker} className="px-4 text-[13px] leading-snug text-muted-foreground">
              {blocker}
            </p>
          ))}
          <Button
            className="h-11 w-full"
            disabled={state.busy !== null || state.blockers.length > 0}
            onClick={() => void state.approve()}
          >
            {state.busy === 'approve'
              ? translate('web.phone.plan.approving', 'Approving…')
              : translate('web.phone.plan.approve', 'Approve revision {{revision}}', {
                  revision: overview.plan.revision
                })}
          </Button>
        </div>
      )}
      {state.error ? (
        <p role="alert" className="px-8 pt-3 text-[13px] text-destructive">
          {state.error}
        </p>
      ) : null}
    </PhoneScrollBody>
  )
}
