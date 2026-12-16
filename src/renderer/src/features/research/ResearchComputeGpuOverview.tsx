import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { RAISED_CARD } from './research-surface-classes'
import type { ResearchGpuHostBudget } from '../../../../shared/research/research-gpu-budget'
import type { ResearchGpuPolicy } from '../../../../shared/research/research-gpu-policy'
import type { ResearchComputeHostInput } from './research-compute-usage'
import { ResearchGpuLimitsDialog } from './ResearchGpuLimitsDialog'
import { summarizeSlurmHost, type ResearchSlurmHostSummary } from './research-slurm-summary'
import { ResearchGpuFillBar } from './ResearchGpuFillBar'
import { formatGpuCount } from './research-compute-format'

type OverviewCard = {
  targetId: string
  hostLabel: string
  source: string
  allocated: number
  total: number
  lines: string[]
  nodes: ResearchSlurmHostSummary['nodes']
  slurm: boolean
}

function overviewCard({
  targetId,
  hostLabel,
  sample
}: ResearchComputeHostInput): OverviewCard | null {
  if (sample.slurm.status !== 'missing' && sample.slurm.nodes.length) {
    const summary = summarizeSlurmHost(sample)
    return {
      targetId,
      hostLabel,
      source: translate(
        'research.computePage.overview.slurmSource',
        'SLURM · {{ready}} of {{total}} nodes ready',
        { ready: summary.schedulableNodeCount, total: summary.nodeCount }
      ),
      allocated: summary.gpuAllocated,
      total: summary.gpuTotal,
      lines: [
        [
          translate(
            'research.computePage.overview.slurmLine',
            '{{free}} unallocated on ready nodes · {{running}} running · {{pending}} pending',
            {
              free: summary.gpuUnallocated,
              running: summary.runningJobs,
              pending: summary.pendingJobs
            }
          ),
          summary.pendingGpus
            ? translate('research.computePage.overview.requested', '({{gpus}} requested)', {
                gpus: formatGpuCount(summary.pendingGpus)
              })
            : null
        ]
          .filter(Boolean)
          .join(' '),
        summary.byGpuType
          .map((entry) => `${entry.type} ${entry.allocated}/${entry.total}`)
          .join(' · ')
      ].filter(Boolean),
      nodes: summary.nodes,
      slurm: true
    }
  }
  if (sample.gpu.status === 'ok' && sample.gpu.devices.length) {
    // Why "with processes": nvidia-smi knows usage, not scheduler allocation.
    const busy = new Set(sample.gpu.processes.map((process) => process.gpuUuid)).size
    return {
      targetId,
      hostLabel,
      source: 'nvidia-smi',
      allocated: busy,
      total: sample.gpu.devices.length,
      lines: [
        translate(
          'research.computePage.overview.idleGpus',
          '{{count}} with no compute process observed',
          { count: sample.gpu.devices.length - busy }
        )
      ],
      nodes: [],
      slurm: false
    }
  }
  return null
}

/** Each picked host's GPUs at a glance, above the project list. */
function BudgetRow({
  budget,
  hostLabel,
  onEdit
}: {
  budget: ResearchGpuHostBudget | undefined
  hostLabel: string
  onEdit: () => void
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-muted/60 px-3 py-2 text-xs dark:bg-muted/45">
      {budget ? (
        <>
          <span className="shrink-0 font-medium">
            {translate('research.computePage.overview.budget', 'Your budget')}
          </span>
          <ResearchGpuFillBar
            className="flex-1"
            used={Math.min(budget.usedGpus, budget.maxGpus)}
            total={budget.maxGpus}
            label={translate(
              'research.computePage.overview.budgetLabel',
              '{{host}}: {{used}} of your {{max}} GPUs',
              { host: hostLabel, used: budget.usedGpus, max: budget.maxGpus }
            )}
          />
          <span className="shrink-0 tabular-nums">
            {budget.usedGpus} / {budget.maxGpus}
            {budget.held.length
              ? ` · ${translate('research.computePage.overview.held', '{{count}} held', { count: budget.held.length })}`
              : ''}
          </span>
        </>
      ) : (
        <span className="flex-1 text-muted-foreground">
          {translate('research.computePage.overview.noLimits', 'No GPU limits set for you here')}
        </span>
      )}
      <Button variant="ghost" size="xs" onClick={onEdit}>
        {budget
          ? translate('research.computePage.overview.editLimits', 'Edit limits')
          : translate('research.computePage.overview.setLimits', 'Set limits')}
      </Button>
    </div>
  )
}

export function ResearchComputeGpuOverview({
  readings,
  budgets,
  policy,
  onSavePolicy
}: {
  readings: readonly ResearchComputeHostInput[]
  budgets: ReadonlyMap<string, ResearchGpuHostBudget>
  policy: ResearchGpuPolicy
  /** Absent when this window's preload cannot store GPU limits. */
  onSavePolicy?: (next: ResearchGpuPolicy) => Promise<void>
}): React.JSX.Element | null {
  const [limitsTargetId, setLimitsTargetId] = useState<string | null>(null)
  const cards = readings.flatMap((reading) => overviewCard(reading) ?? [])
  const limitsReading = readings.find((reading) => reading.targetId === limitsTargetId)
  if (!cards.length) {
    return null
  }
  return (
    <section
      className="space-y-2"
      aria-label={translate('research.computePage.overview.title', 'GPU allocation')}
    >
      <h2 className="text-[15px] font-medium">
        {translate('research.computePage.overview.title', 'GPU allocation')}
      </h2>
      <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <article key={card.targetId} className={cn(RAISED_CARD, 'space-y-3 p-4')}>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="truncate text-sm font-medium">{card.hostLabel}</h3>
              <span className="shrink-0 text-xs text-muted-foreground">{card.source}</span>
            </div>
            <div className="flex items-center gap-3">
              <ResearchGpuFillBar
                className="flex-1"
                used={card.allocated}
                total={card.total}
                label={translate(
                  'research.computePage.overview.inUseLabel',
                  '{{host}}: {{used}} of {{total}} GPUs in use',
                  { host: card.hostLabel, used: card.allocated, total: card.total }
                )}
              />
              <span className="text-sm font-medium tabular-nums">
                {translate('research.computePage.overview.inUse', '{{used}} / {{total}} GPUs', {
                  used: card.allocated,
                  total: card.total
                })}
              </span>
            </div>
            {card.slurm && onSavePolicy ? (
              <BudgetRow
                budget={budgets.get(card.targetId)}
                hostLabel={card.hostLabel}
                onEdit={() => setLimitsTargetId(card.targetId)}
              />
            ) : null}
            {card.lines.map((line) => (
              <p key={line} className="text-xs text-muted-foreground">
                {line}
              </p>
            ))}
            {card.nodes.length ? (
              <ul
                className="grid grid-cols-2 gap-x-4 gap-y-1 pt-1 text-2xs"
                aria-label={translate('research.computePage.overview.nodes', '{{host}} nodes', {
                  host: card.hostLabel
                })}
              >
                {card.nodes.map((node) => (
                  <li
                    key={node.name}
                    className={cn(
                      'flex items-center gap-2',
                      !node.schedulable && 'text-muted-foreground'
                    )}
                    title={`${node.name} · ${node.partition} · ${node.state} · ${node.gpuTypes.join(', ')}`}
                  >
                    <span className="w-12 shrink-0 truncate font-mono">{node.name}</span>
                    <ResearchGpuFillBar
                      className="flex-1"
                      used={node.gpuUsed}
                      total={node.gpuTotal}
                      unavailable={!node.schedulable}
                      label={
                        node.schedulable
                          ? translate(
                              'research.computePage.overview.nodeAllocated',
                              '{{name}}: {{used}} of {{total}} GPUs allocated',
                              { name: node.name, used: node.gpuUsed, total: node.gpuTotal }
                            )
                          : translate(
                              'research.computePage.overview.nodeAllocatedState',
                              '{{name}}: {{used}} of {{total}} GPUs allocated, {{state}}',
                              {
                                name: node.name,
                                used: node.gpuUsed,
                                total: node.gpuTotal,
                                state: node.state
                              }
                            )
                      }
                    />
                    <span className="w-12 shrink-0 truncate text-right tabular-nums">
                      {node.schedulable
                        ? `${node.gpuUsed}/${node.gpuTotal}`
                        : node.state.replace(/[*~#!%$@^+-].*$/, '')}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
      </div>
      {onSavePolicy ? (
        <ResearchGpuLimitsDialog
          target={
            limitsReading
              ? {
                  targetId: limitsReading.targetId,
                  hostLabel: limitsReading.hostLabel,
                  projects: [
                    ...new Map(
                      limitsReading.workspaces.map((workspace) => [
                        workspace.projectKey,
                        { projectKey: workspace.projectKey, projectName: workspace.projectName }
                      ])
                    ).values()
                  ]
                }
              : null
          }
          policy={policy}
          onClose={() => setLimitsTargetId(null)}
          onSave={onSavePolicy}
        />
      ) : null}
    </section>
  )
}
