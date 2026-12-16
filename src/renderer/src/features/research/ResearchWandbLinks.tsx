import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type {
  ExperimentRecord,
  ResearchRunRecord
} from '../../../../shared/research/research-records'
import type { ResearchRunManifest } from '../../../../shared/research/research-run-manifest'
import { wandbGroupUrl, wandbRunUrl } from '../../../../shared/research/research-wandb'
import { useProjectWandbSettings } from './research-project-wandb'

export function openWandb(url: string): void {
  void window.api.shell.openUrl(url)
}

type WandbExperiment = Pick<
  ExperimentRecord,
  'hostId' | 'workspaceId' | 'workspacePath' | 'catalogSlug'
>

/** The Experiment's runs as a W&B group; null while the project does not mirror to W&B. */
export function useResearchWandbExperimentUrl(
  experiment: WandbExperiment | null | undefined
): string | null {
  const settings = useProjectWandbSettings(experiment)
  return experiment?.catalogSlug ? wandbGroupUrl(settings, experiment.catalogSlug) : null
}

/** The Experiment's runs as a W&B group; only when the project mirrors to W&B. */
export function ResearchWandbExperimentLink({
  experiment
}: {
  experiment: WandbExperiment
}): React.JSX.Element | null {
  const url = useResearchWandbExperimentUrl(experiment)
  if (!url) {
    return null
  }
  return (
    <Button size="sm" variant="ghost" title={url} onClick={() => openWandb(url)}>
      <ExternalLink aria-hidden />
      Open in W&B
    </Button>
  )
}

/** The Run's W&B page and the mirror's warning, read from run.json; nulls while W&B is off. */
export function useResearchRunWandb(
  run: Pick<ResearchRunRecord, 'hostId' | 'workspaceId' | 'workspacePath'>,
  manifest: ResearchRunManifest | null
): { url: string | null; warning: string | null } {
  const settings = useProjectWandbSettings(run)
  const record = manifest?.wandb
  if (!settings?.enabled || !record) {
    return { url: null, warning: null }
  }
  return { url: wandbRunUrl(settings, record), warning: record.warning ?? null }
}

export function ResearchWandbRunButton({ url }: { url: string }): React.JSX.Element {
  return (
    <Button size="sm" variant="outline" title={url} onClick={() => openWandb(url)}>
      <ExternalLink aria-hidden />
      Open in W&B
    </Button>
  )
}
