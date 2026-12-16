import { translate } from '@/i18n/i18n'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import type { ResearchPlanRequest } from '../../../../shared/research/research-plans'
import { decideRequest, formatHours, type PlanSelection } from './research-plan-view-state'
import { INSET_WELL, TAG_CHIP } from './research-surface-classes'
import { PlanSection } from './ResearchPlanSection'

// Mirrors PREMORTEM_REVIEWERS in research-plan-reviewers.mjs; an unknown ID shows as itself.
function reviewerName(id: string): string | null {
  switch (id) {
    case 'R1':
      return translate('research.plan.premortem.r1', 'Closest-prior expert')
    case 'R2':
      return translate('research.plan.premortem.r2', 'Breadth and practicality')
    case 'R3':
      return translate('research.plan.premortem.r3', 'Evidence and mechanism')
    default:
      return null
  }
}

function AskDecision({
  request,
  selection,
  readOnly,
  onChange
}: {
  request: ResearchPlanRequest
  selection: PlanSelection
  readOnly: boolean
  onChange: (next: PlanSelection) => void
}): React.JSX.Element {
  const decision = selection.decisions.get(request.id)
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-2xs text-status-warning">
          {translate('research.plan.premortem.yourCall', 'Your call')}
          {request.costGpuHours !== null
            ? ` · ${translate('research.plan.premortem.about', 'about {{hours}} GPU-h', {
                hours: formatHours(request.costGpuHours)
              })}`
            : ''}
        </span>
        <ToggleGroup
          type="single"
          variant="outline"
          size="xs"
          value={decision?.decision ?? ''}
          disabled={readOnly}
          aria-label={translate('research.plan.premortem.decide', 'Decide {{id}}', {
            id: request.id
          })}
          onValueChange={(value) => {
            if (value === 'include' || value === 'out-of-scope') {
              onChange(
                decideRequest(selection, request, {
                  decision: value,
                  reason: decision?.reason ?? request.reason ?? ''
                })
              )
            }
          }}
        >
          <ToggleGroupItem value="include">
            {translate('research.plan.premortem.include', 'Include')}
          </ToggleGroupItem>
          <ToggleGroupItem value="out-of-scope">
            {translate('research.plan.premortem.leaveOut', 'Leave out')}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      {decision?.decision === 'out-of-scope' ? (
        <Input
          density="compact"
          value={decision.reason}
          readOnly={readOnly}
          placeholder={translate(
            'research.plan.premortem.whyPlaceholder',
            'Why leave it out? It goes into the plan as out of scope.'
          )}
          aria-label={translate(
            'research.plan.premortem.reasonAria',
            'Reason for leaving out {{id}}',
            {
              id: request.id
            }
          )}
          aria-invalid={!decision.reason.trim() && !readOnly}
          onChange={(event) =>
            onChange(
              decideRequest(selection, request, {
                decision: 'out-of-scope',
                reason: event.target.value
              })
            )
          }
        />
      ) : null}
    </div>
  )
}

function Resolution({ request }: { request: ResearchPlanRequest }): React.JSX.Element {
  if (request.resolution === 'plan') {
    return (
      <p className="mt-1.5 text-2xs text-muted-foreground">
        {translate('research.plan.premortem.inPlan', 'In the plan:')}{' '}
        <span className="font-mono text-foreground">{request.items.join(', ') || '—'}</span>
      </p>
    )
  }
  if (request.resolution === 'out-of-scope') {
    return (
      <p className="mt-1.5 text-2xs text-muted-foreground">
        {translate('research.plan.premortem.outOfScope', 'Out of scope:')}{' '}
        <span className="text-foreground">
          {request.reason ?? translate('research.plan.premortem.noReason', 'no reason given')}
        </span>
      </p>
    )
  }
  return (
    <p className="mt-1.5 text-2xs text-status-warning">
      {translate('research.plan.premortem.unresolved', 'Not resolved by the agent yet.')}
    </p>
  )
}

function RequestItem({
  request,
  selection,
  readOnly,
  onChange
}: {
  request: ResearchPlanRequest
  selection: PlanSelection
  readOnly: boolean
  onChange: (next: PlanSelection) => void
}): React.JSX.Element {
  return (
    <li className={cn(INSET_WELL, 'p-3')}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-2xs text-muted-foreground">{request.id}</span>
        <span className={TAG_CHIP}>
          {request.categoryLabel}
          {request.categoryRate !== null
            ? ` · ${translate('research.plan.premortem.askedIn', 'asked in {{rate}}% of papers', {
                rate: request.categoryRate
              })}`
            : ''}
        </span>
        {request.likelihood ? (
          <span className={cn(TAG_CHIP, request.likelyDemand && 'text-foreground')}>
            {translate('research.plan.premortem.likelihood', '{{level}} likelihood', {
              level: request.likelihood
            })}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 text-xs text-foreground">{request.request}</p>
      {request.why ? <p className="mt-0.5 text-2xs text-muted-foreground">{request.why}</p> : null}
      {request.resolution === 'ask' ? (
        <>
          {request.reason ? (
            <p className="mt-1.5 text-2xs text-muted-foreground">
              {translate('research.plan.premortem.agent', 'Agent: {{reason}}', {
                reason: request.reason
              })}
            </p>
          ) : null}
          <AskDecision
            request={request}
            selection={selection}
            readOnly={readOnly}
            onChange={onChange}
          />
        </>
      ) : (
        <Resolution request={request} />
      )}
    </li>
  )
}

/** What simulated reviewers would demand, by reviewer, with how each request is answered. */
export function ResearchPlanPremortem({
  requests,
  selection,
  readOnly,
  onChange
}: {
  requests: readonly ResearchPlanRequest[]
  selection: PlanSelection
  readOnly: boolean
  onChange: (next: PlanSelection) => void
}): React.JSX.Element {
  const reviewers = [...new Set(requests.map((request) => request.reviewer ?? 'Other'))]
  const asks = requests.filter((request) => request.resolution === 'ask').length
  return (
    <PlanSection
      title={translate('research.plan.premortem.title', 'Reviewer pre-mortem')}
      hint={
        requests.length
          ? `${translate(
              'research.plan.premortem.count',
              '{{count}} requests from simulated reviewers',
              {
                count: requests.length,
                defaultValue_one: '{{count}} request from simulated reviewers'
              }
            )}${
              asks
                ? `; ${translate(
                    'research.plan.premortem.asks',
                    '{{count}} left for you to decide',
                    {
                      count: asks
                    }
                  )}`
                : ''
            }.`
          : translate(
              'research.plan.premortem.none',
              'The agent has not run the simulated reviewers yet.'
            )
      }
    >
      <div className="space-y-4">
        {reviewers.map((reviewer) => (
          <div key={reviewer}>
            <h3 className="mb-2 text-xs text-muted-foreground">
              <span className="font-mono">{reviewer}</span>
              {reviewerName(reviewer) ? ` · ${reviewerName(reviewer)}` : ''}
            </h3>
            <ul className="grid items-start gap-2 md:grid-cols-2">
              {requests
                .filter((request) => (request.reviewer ?? 'Other') === reviewer)
                .map((request) => (
                  <RequestItem
                    key={request.id}
                    request={request}
                    selection={selection}
                    readOnly={readOnly}
                    onChange={onChange}
                  />
                ))}
            </ul>
          </div>
        ))}
      </div>
    </PlanSection>
  )
}
