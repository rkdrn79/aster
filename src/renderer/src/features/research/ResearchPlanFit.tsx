import { translate } from '@/i18n/i18n'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { lossText, type PlanBudgetFit } from '../../../../research-harness/research-plan-fit.mjs'
import { formatHours } from './research-plan-view-state'
import { NOTICE_CARD } from './research-surface-classes'

const SHOWN = 8

/**
 * When the kept runs take more than the compute less its spare share: the lowest-priority runs to
 * cut, each with what it loses. Taking them only unchecks them; the person still approves.
 */
export function ResearchPlanFit({
  fit,
  readOnly,
  onApply
}: {
  fit: PlanBudgetFit
  readOnly: boolean
  onApply: () => void
}): React.JSX.Element | null {
  if (readOnly || fit.plannableGpuHours === null || !fit.suggestions.length) {
    return null
  }
  const spare = Math.round(fit.budget.reserve * 100)
  const shown = fit.suggestions.slice(0, SHOWN)
  const hidden = fit.suggestions.length - shown.length
  return (
    <div className={cn(NOTICE_CARD, 'mt-3 p-3 text-xs')} aria-live="polite">
      <div className="flex flex-wrap items-start gap-3">
        <p className="min-w-0 flex-1">
          {translate(
            'research.plan.fit.summary',
            'Kept runs take {{kept}} GPU-h. With {{spare}}% kept spare for reruns, {{fit}} fit. Lowest priority first, these would make room:',
            {
              kept: formatHours(fit.keptGpuHours),
              spare,
              fit: formatHours(fit.plannableGpuHours)
            }
          )}
        </p>
        <Button size="xs" variant="outline" onClick={onApply}>
          {translate('research.plan.fit.cut', 'Cut these {{count}} runs', {
            count: fit.suggestions.length,
            defaultValue_one: 'Cut this run'
          })}
        </Button>
      </div>
      <ul className="mt-2 space-y-1">
        {shown.map((entry) => {
          const loss = lossText(entry.loses)
          return (
            <li key={entry.cell} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-mono">{entry.cell}</span>
              <span className="tabular-nums text-muted-foreground">
                {entry.tier} ·{' '}
                {translate('research.plan.fit.hours', '{{hours}} h', {
                  hours: formatHours(entry.gpuHours)
                })}
              </span>
              <span className={loss ? 'text-status-warning' : 'text-muted-foreground'}>
                {loss ??
                  translate(
                    'research.plan.fit.noLoss',
                    'No claim or reviewer request loses its evidence'
                  )}
              </span>
            </li>
          )
        })}
      </ul>
      {hidden > 0 ? (
        <p className="mt-1 text-muted-foreground">
          {translate('research.plan.fit.more', 'And {{count}} more runs.', {
            count: hidden,
            defaultValue_one: 'And {{count}} more run.'
          })}
        </p>
      ) : null}
      {fit.fitsAfter ? null : (
        <p className="mt-2 text-destructive">
          {translate(
            'research.plan.fit.stillOver',
            'Even these cuts leave it over: state more compute or cut must runs.'
          )}
        </p>
      )}
    </div>
  )
}
