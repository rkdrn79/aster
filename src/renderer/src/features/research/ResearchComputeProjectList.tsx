import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import type { ResearchComputeProjectUsage } from './research-compute-usage'
import { ResearchComputeProjectDot } from './ResearchComputeProjectDot'
import { cn } from '@/lib/utils'
import { RAISED_CARD } from './research-surface-classes'
import { formatGpuCount } from './research-compute-format'
import { ResearchGpuProcessTable } from './ResearchGpuProcessTable'
import { ResearchSlurmJobTable, type ResearchSlurmJobActions } from './ResearchSlurmJobTable'
import { useResearchJobWatchLabels } from './use-research-job-watches'

function usageSummary(usage: ResearchComputeProjectUsage): string {
  const parts: string[] = []
  if (usage.runningJobs) {
    parts.push(
      translate('research.computePage.projectList.running', '{{jobs}} running · {{gpus}}', {
        jobs: usage.runningJobs,
        gpus: formatGpuCount(usage.runningGpus)
      })
    )
  }
  if (usage.pendingJobs) {
    parts.push(
      usage.pendingGpus
        ? translate(
            'research.computePage.projectList.pendingRequested',
            '{{jobs}} pending · {{gpus}} requested',
            { jobs: usage.pendingJobs, gpus: formatGpuCount(usage.pendingGpus) }
          )
        : translate('research.computePage.projectList.pending', '{{jobs}} pending', {
            jobs: usage.pendingJobs
          })
    )
  }
  const otherJobs = usage.jobs.length - usage.runningJobs - usage.pendingJobs
  if (otherJobs) {
    parts.push(
      translate('research.computePage.projectList.other', '{{count}} other', { count: otherJobs })
    )
  }
  if (usage.processes.length) {
    parts.push(
      translate('research.computePage.projectList.processesOn', '{{processes}} on {{gpus}}', {
        processes: translate(
          'research.computePage.projectList.processes',
          '{{count}} GPU processes',
          {
            count: usage.processes.length,
            defaultValue_one: '{{count}} GPU process'
          }
        ),
        gpus: formatGpuCount(usage.processGpus)
      })
    )
  }
  return parts.join(' · ')
}

export function ResearchComputeProjectList({
  usages,
  jobActions,
  budgetNotes
}: {
  usages: readonly ResearchComputeProjectUsage[]
  jobActions: ResearchSlurmJobActions
  /** Per project key, e.g. `my-cluster 2/4 GPUs · high`, where it has GPU limits. */
  budgetNotes: ReadonlyMap<string, string[]>
}): React.JSX.Element {
  const [showOtherWork, setShowOtherWork] = useState(false)
  const watchLabels = useResearchJobWatchLabels()
  // Why: Compute follows the projects open in Aster; work elsewhere stays one click away.
  const other = usages.find((usage) => usage.projectKey === null)
  const otherCount = (other?.jobs.length ?? 0) + (other?.processes.length ?? 0)
  const visible = usages.filter((usage) => usage.projectKey !== null || showOtherWork)
  return (
    <div className="space-y-4">
      {visible.some((usage) => usage.projectKey !== null) ? null : (
        <p className="rounded-xl bg-muted/60 px-5 py-4 text-sm text-muted-foreground dark:bg-muted/45">
          {translate(
            'research.computePage.projectList.empty',
            'No jobs or GPU processes in your open projects'
          )}
        </p>
      )}
      {otherCount ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {translate(
            'research.computePage.projectList.otherWork',
            '{{count}} jobs on these hosts are outside your open projects.',
            {
              count: otherCount,
              defaultValue_one: '{{count}} job on these hosts is outside your open projects.'
            }
          )}
          <Button variant="ghost" size="xs" onClick={() => setShowOtherWork(!showOtherWork)}>
            {showOtherWork
              ? translate('research.computePage.projectList.hide', 'Hide')
              : translate('research.computePage.projectList.show', 'Show')}
          </Button>
        </p>
      ) : null}
      {visible.map((usage) => (
        <section
          key={usage.projectKey ?? 'unmatched'}
          className={cn(RAISED_CARD, 'overflow-hidden')}
          aria-label={
            usage.projectName ??
            translate(
              'research.computePage.projectList.outsideLabel',
              'Work outside your open projects'
            )
          }
        >
          <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-4 pb-2">
            <div className="flex min-w-0 items-center gap-2">
              <ResearchComputeProjectDot color={usage.badgeColor} />
              <h2 className="truncate text-sm font-medium">
                {usage.projectName ??
                  translate(
                    'research.computePage.projectList.outsideTitle',
                    'Outside your open projects'
                  )}
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">{usageSummary(usage)}</p>
            {usage.projectKey && budgetNotes.get(usage.projectKey)?.length ? (
              <p className="text-xs text-muted-foreground">
                {translate('research.computePage.projectList.limits', 'Limits: {{limits}}', {
                  limits: budgetNotes.get(usage.projectKey)?.join(' · ')
                })}
              </p>
            ) : null}
            {usage.projectKey === null ? (
              <p className="w-full text-xs text-muted-foreground">
                {translate(
                  'research.computePage.projectList.unmatched',
                  "The WorkDir, batch script or process directory is in no open project's folder on that host. Choose Link folder to file a job under one of your open projects."
                )}
              </p>
            ) : null}
          </header>
          {usage.jobs.length ? (
            <ResearchSlurmJobTable
              entries={usage.jobs}
              actions={jobActions}
              watchLabels={watchLabels}
            />
          ) : null}
          {usage.processes.length ? (
            <div className={usage.jobs.length ? 'pt-2' : undefined}>
              {usage.jobs.length ? (
                <p className="px-4 pt-3 text-xs font-medium text-muted-foreground">
                  {translate(
                    'research.computePage.projectList.gpuProcesses',
                    'GPU processes (nvidia-smi)'
                  )}
                </p>
              ) : null}
              <ResearchGpuProcessTable entries={usage.processes} />
            </div>
          ) : null}
        </section>
      ))}
    </div>
  )
}
