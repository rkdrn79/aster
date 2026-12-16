import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { translate } from '@/i18n/i18n'
import { DEFAULT_PARTITION, type Fields } from './research-slurm-submit-request'
import type { summarizeSlurmPartitions } from './research-slurm-summary'

/** The job's own fields in the New SLURM job dialog: what to run, partition, resources, name. */
export function ResearchSlurmJobFields({
  fields,
  partitions,
  set
}: {
  fields: Fields
  partitions: ReturnType<typeof summarizeSlurmPartitions>
  set: (patch: Partial<Fields>) => void
}): React.JSX.Element {
  return (
    <>
      <div className="space-y-2 sm:col-span-2">
        <ToggleGroup
          type="single"
          variant="segmented"
          size="xs"
          spacing={1}
          value={fields.runKind}
          aria-label={translate('research.slurmSubmit.whatToRun', 'What to run')}
          onValueChange={(next) => {
            if (next === 'script' || next === 'command') {
              set({ runKind: next })
            }
          }}
        >
          <ToggleGroupItem value="script">
            {translate('research.slurmSubmit.batchScript', 'Batch script')}
          </ToggleGroupItem>
          <ToggleGroupItem value="command">
            {translate('research.slurmSubmit.command', 'Command')}
          </ToggleGroupItem>
        </ToggleGroup>
        {fields.runKind === 'script' ? (
          <Input
            value={fields.scriptPath}
            onChange={(event) => set({ scriptPath: event.target.value })}
            placeholder="scripts/train.sbatch"
            aria-label={translate('research.slurmSubmit.scriptPath', 'Batch script path')}
          />
        ) : (
          <Textarea
            value={fields.command}
            onChange={(event) => set({ command: event.target.value })}
            placeholder="python train.py --config configs/lora.yaml"
            aria-label={translate('research.slurmSubmit.commandField', 'Command')}
            rows={3}
            variant="code"
            className="resize-y"
          />
        )}
        <p className="text-muted-foreground">
          {fields.runKind === 'script'
            ? translate(
                'research.slurmSubmit.scriptHint',
                'Relative to the working directory. Fields you leave empty keep the script’s #SBATCH lines.'
              )
            : translate(
                'research.slurmSubmit.commandHint',
                'sbatch --wrap runs this with /bin/sh in the working directory.'
              )}
        </p>
      </div>
      <div className="space-y-1 sm:col-span-2">
        <p className="font-medium">{translate('research.slurmSubmit.partition', 'Partition')}</p>
        <Select value={fields.partition} onValueChange={(partition) => set({ partition })}>
          <SelectTrigger
            className="w-full"
            aria-label={translate('research.slurmSubmit.partition', 'Partition')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DEFAULT_PARTITION}>
              {translate('research.slurmSubmit.clusterDefault', 'Cluster default')}
            </SelectItem>
            {partitions.map((partition) => (
              <SelectItem key={partition.partition} value={partition.partition}>
                {translate(
                  'research.slurmSubmit.partitionOption',
                  '{{name}} · {{free}} of {{total}} GPUs unallocated · {{pending}} pending',
                  {
                    name: partition.partition,
                    free: partition.gpuUnallocated,
                    total: partition.gpuTotal,
                    pending: partition.pendingJobs
                  }
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {(
        [
          ['gpus', translate('research.slurmSubmit.gpus', 'GPUs'), '1'],
          ['cpusPerTask', translate('research.slurmSubmit.cpusPerTask', 'CPUs per task'), '8'],
          ['memory', translate('research.slurmSubmit.memory', 'Memory'), '64G'],
          ['timeLimit', translate('research.slurmSubmit.timeLimit', 'Time limit'), '1-00:00:00']
        ] as const
      ).map(([key, label, placeholder]) => (
        <label key={key} className="space-y-1 font-medium">
          {label}
          <Input
            value={fields[key]}
            onChange={(event) => set({ [key]: event.target.value })}
            placeholder={placeholder}
            className="mt-1"
          />
        </label>
      ))}
      <label className="space-y-1 font-medium sm:col-span-2">
        {translate('research.slurmSubmit.jobName', 'Job name')}
        <Input
          value={fields.jobName}
          onChange={(event) => set({ jobName: event.target.value })}
          placeholder={translate(
            'research.slurmSubmit.jobNameHint',
            'Script or command name when empty'
          )}
          className="mt-1"
        />
      </label>
    </>
  )
}
