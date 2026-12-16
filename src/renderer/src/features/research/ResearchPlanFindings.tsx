import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchPlanFinding } from '../../../../shared/research/research-plans'
import { PlanSection } from './ResearchPlanSection'

function severityView(severity: ResearchPlanFinding['severity']): {
  label: string
  className: string
} {
  switch (severity) {
    case 'fail':
      return { label: translate('research.plan.check.fail', 'Fail'), className: 'text-destructive' }
    case 'warn':
      return {
        label: translate('research.plan.check.warn', 'Warn'),
        className: 'text-status-warning'
      }
    case 'info':
      return {
        label: translate('research.plan.check.info', 'Info'),
        className: 'text-muted-foreground'
      }
  }
}

/** `plan check` on this revision: the checklist items the plan does not meet yet. */
export function ResearchPlanFindings({
  findings,
  summary
}: {
  findings: readonly ResearchPlanFinding[]
  summary: { fail: number; warn: number; info: number }
}): React.JSX.Element {
  return (
    <PlanSection
      title={translate('research.plan.check.title', 'Plan check')}
      hint={
        findings.length
          ? translate(
              'research.plan.check.summary',
              '{{fail}} fail, {{warn}} warn, {{info}} info. Fails block the agent from submitting.',
              { fail: summary.fail, warn: summary.warn, info: summary.info }
            )
          : translate('research.plan.check.none', 'No findings on this revision.')
      }
    >
      {findings.length ? (
        <ul className="space-y-2">
          {findings.map((finding) => (
            <li key={finding.id} className="flex gap-3 text-xs">
              <span
                className={cn('w-9 shrink-0 font-medium', severityView(finding.severity).className)}
              >
                {severityView(finding.severity).label}
              </span>
              <div className="min-w-0">
                <span className="font-mono text-2xs text-muted-foreground">{finding.check}</span>
                <p className="text-foreground">{finding.text}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </PlanSection>
  )
}
