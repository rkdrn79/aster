import { ChevronRight } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import type {
  ResearchComputeHostInput,
  ResearchComputeProcessEntry
} from './research-compute-usage'
import { ResearchGpuBoard } from './ResearchGpuBoard'
import { ResearchSlurmClusterPanel } from './ResearchSlurmClusterPanel'

/** Per-host partitions, nodes and GPUs, folded below the overview so the page stays one view. */
export function ResearchComputeClusterView({
  readings,
  processes,
  gpuSelection,
  onGpuSelectionChange
}: {
  /** One probe reading per host the user picked to read, not every configured host. */
  readings: readonly ResearchComputeHostInput[]
  processes: readonly ResearchComputeProcessEntry[]
  gpuSelection: Readonly<Record<string, readonly number[]>>
  onGpuSelectionChange: (targetId: string, indices: number[]) => void
}): React.JSX.Element | null {
  if (!readings.length) {
    return null
  }
  return (
    <Collapsible>
      <CollapsibleTrigger variant="row">
        <span className="flex items-center gap-2 text-[15px] font-medium">
          <ChevronRight
            aria-hidden
            className="size-4 text-muted-foreground transition-transform duration-(--duration-base) ease-out-quint group-data-[state=open]:rotate-90 motion-reduce:transition-none"
          />
          {translate('research.computePage.cluster.title', 'Partitions, nodes and GPUs')}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-8 pt-3">
          {readings.map(({ targetId, hostLabel, sample }) => (
            <section
              key={targetId}
              className="space-y-3"
              aria-label={translate('research.computePage.cluster.hostLabel', '{{host}} compute', {
                host: hostLabel
              })}
            >
              <header>
                <h2 className="text-sm font-medium">{hostLabel}</h2>
                <p className="text-xs text-muted-foreground">
                  {[
                    sample.slurm.version,
                    sample.remoteUser
                      ? translate(
                          'research.computePage.cluster.signedInAs',
                          'signed in as {{user}}',
                          {
                            user: sample.remoteUser
                          }
                        )
                      : null
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </header>
              {sample.slurm.status !== 'missing' ? (
                <ResearchSlurmClusterPanel sample={sample} />
              ) : null}
              {sample.gpu.status === 'ok' ? (
                <ResearchGpuBoard
                  devices={sample.gpu.devices}
                  entries={processes.filter((entry) => entry.targetId === targetId)}
                  selected={gpuSelection[targetId] ?? []}
                  onSelectedChange={(indices) => onGpuSelectionChange(targetId, indices)}
                />
              ) : sample.gpu.status === 'error' && sample.slurm.status === 'ok' ? (
                <p
                  className="text-xs text-muted-foreground"
                  title={sample.gpu.message ?? undefined}
                >
                  {translate(
                    'research.computePage.cluster.noNvidiaSmi',
                    'nvidia-smi is not usable on this login node; GPU counts above come from SLURM.'
                  )}
                </p>
              ) : null}
            </section>
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
