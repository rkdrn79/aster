import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { translate } from '@/i18n/i18n'
import type { ResearchComputeSample } from '../../../../shared/research/research-compute-probe'
import { buildSlurmSubmitCommand } from '../../../../shared/research/research-slurm-actions'
import { matchResearchComputeFolder } from '../../../../shared/research/research-compute-folder-match'
import {
  decideGpuSubmission,
  type ResearchGpuHostBudget
} from '../../../../shared/research/research-gpu-budget'
import { asterSlurmJobComment } from '../../../../shared/research/research-gpu-policy'
import { formatSlurmTimestamp } from './research-compute-format'
import type { ResearchComputeWorkspace } from './research-compute-workspaces'
import { chooseResearchGpuPlacement } from './research-gpu-placement'
import { ResearchSlurmJobFields } from './ResearchSlurmJobFields'
import { ResearchSlurmPlacementFields } from './ResearchSlurmPlacementFields'
import {
  DEFAULT_PARTITION,
  draftRequest,
  projectRoots,
  type Fields
} from './research-slurm-submit-request'
import { summarizeSlurmPartitions } from './research-slurm-summary'

export type SlurmSubmitHost = {
  targetId: string
  label: string
  sample: ResearchComputeSample
  workspaces: readonly ResearchComputeWorkspace[]
  dial: boolean
  /** Null when the user set no GPU limits for this host. */
  budget: ResearchGpuHostBudget | null
}

function SubmitDialogBody({
  hosts,
  initialTargetId,
  onClose,
  onSubmitted
}: {
  hosts: readonly SlurmSubmitHost[]
  initialTargetId: string
  onClose: () => void
  onSubmitted: (targetId: string) => void
}): React.JSX.Element {
  const [targetId, setTargetId] = useState(initialTargetId)
  const [placementMode, setPlacementMode] = useState<'manual' | 'auto'>('manual')
  const [autoProjectKey, setAutoProjectKey] = useState('')
  const [fields, setFields] = useState<Fields>({
    workDir: '',
    runKind: 'script',
    scriptPath: '',
    command: '',
    jobName: '',
    partition: DEFAULT_PARTITION,
    gpus: '1',
    cpusPerTask: '',
    memory: '',
    timeLimit: ''
  })
  const [busy, setBusy] = useState<'check' | 'submit' | null>(null)
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null)
  const linkedProjects = [
    ...new Map(
      hosts.flatMap((entry) =>
        entry.workspaces.map((workspace) => [workspace.projectKey, workspace.projectName] as const)
      )
    ).entries()
  ]
  const requestedGpus = /^\d+$/.test(fields.gpus.trim()) ? Number(fields.gpus) : 0
  const placement = chooseResearchGpuPlacement(
    hosts.flatMap((entry) =>
      entry.workspaces
        .filter((workspace) => workspace.projectKey === autoProjectKey)
        .map((workspace) => ({
          targetId: entry.targetId,
          label: entry.label,
          workDir: workspace.path,
          budget: entry.budget
        }))
    ),
    autoProjectKey,
    requestedGpus
  )
  const host =
    hosts.find(
      (entry) => entry.targetId === (placementMode === 'auto' ? placement?.targetId : targetId)
    ) ?? hosts[0]
  const partitions = summarizeSlurmPartitions(host.sample)
  const roots = projectRoots(host.workspaces)
  const { request, problem } = draftRequest({
    ...fields,
    workDir: placementMode === 'auto' ? (placement?.workDir ?? '') : fields.workDir
  })
  const project =
    matchResearchComputeFolder({ cwd: request?.workDir ?? '', command: null }, host.workspaces, {})
      ?.folder ?? null
  const verdict = decideGpuSubmission(host.budget, project?.projectKey ?? null, request?.gpus ?? 0)
  const set = (patch: Partial<Fields>): void => {
    setFields((current) => ({ ...current, ...patch }))
    setOutcome(null)
  }

  async function run(testOnly: boolean): Promise<void> {
    if (placementMode === 'auto' && !placement) {
      setOutcome({
        ok: false,
        text: translate(
          'research.slurmSubmit.noBudgetHost',
          'No linked host has a verified GPU budget for this project.'
        )
      })
      return
    }
    if (!request) {
      setOutcome({
        ok: false,
        text: problem ?? translate('research.slurmSubmit.checkFields', 'Check the job fields.')
      })
      return
    }
    setBusy(testOnly ? 'check' : 'submit')
    setOutcome(null)
    try {
      const result = await window.api.researchCompute.submitJob({
        targetId: host.targetId,
        dial: host.dial,
        request,
        testOnly,
        projectKey: project?.projectKey
      })
      if (result.ok && !testOnly) {
        toast.success(
          result.held
            ? result.message
            : translate('research.slurmSubmit.submitted', 'Submitted job {{id}} on {{host}}', {
                id: result.jobId,
                host: host.label
              })
        )
        onSubmitted(host.targetId)
        onClose()
        return
      }
      const estimate = result.estimate
      const where = [estimate?.nodes, estimate?.partition].filter(Boolean).join(', ')
      setOutcome({
        ok: result.ok,
        text: estimate
          ? [
              translate(
                'research.slurmSubmit.estimate',
                'Estimated start {{time}}{{where}}. No job was created.',
                {
                  time: formatSlurmTimestamp(estimate.startTime),
                  where: where ? ` (${where})` : ''
                }
              ),
              verdict.hold
                ? translate(
                    'research.slurmSubmit.wouldHold',
                    'Under your GPU limits it would wait held: {{reason}}',
                    { reason: verdict.reason }
                  )
                : ''
            ]
              .filter(Boolean)
              .join(' ')
          : result.message
      })
    } catch (cause) {
      setOutcome({ ok: false, text: String(cause) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <DialogContent className="sm:max-w-2xl" scrollable>
      <DialogHeader>
        <DialogTitle>{translate('research.slurmSubmit.title', 'New SLURM job')}</DialogTitle>
        <DialogDescription>
          {translate(
            'research.slurmSubmit.description',
            'Runs sbatch on the host as you. Check start time asks the scheduler for an estimate without creating a job.'
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 text-xs sm:grid-cols-2">
        <ResearchSlurmPlacementFields
          placementMode={placementMode}
          setPlacementMode={(mode) => {
            setPlacementMode(mode)
            set({ partition: DEFAULT_PARTITION })
          }}
          hosts={hosts}
          hostId={host.targetId}
          setHostId={(id) => {
            setTargetId(id)
            set({ partition: DEFAULT_PARTITION })
          }}
          roots={roots}
          workDir={fields.workDir}
          setWorkDir={(path) => set({ workDir: path })}
          autoProjectKey={autoProjectKey}
          setAutoProjectKey={(key) => {
            setAutoProjectKey(key)
            set({ partition: DEFAULT_PARTITION })
          }}
          linkedProjects={linkedProjects}
          placement={placement}
        />
        <ResearchSlurmJobFields fields={fields} partitions={partitions} set={set} />
        <div className="space-y-1 sm:col-span-2">
          <p className="font-medium">
            {translate('research.slurmSubmit.runsOn', 'Runs on {{host}}', { host: host.label })}
          </p>
          <pre className="scrollbar-sleek max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-muted/40 p-3 font-mono text-muted-foreground">
            {request
              ? buildSlurmSubmitCommand(request, false, {
                  hold: verdict.hold,
                  comment: project ? asterSlurmJobComment(project.projectKey) : undefined
                })
              : problem}
          </pre>
          <p className="text-muted-foreground">
            {project
              ? translate('research.slurmSubmit.countsToward', 'Counts toward {{project}}.', {
                  project: project.projectName
                })
              : translate('research.slurmSubmit.noProject', 'Not in an open project folder.')}{' '}
            {host.budget
              ? verdict.hold
                ? translate(
                    'research.slurmSubmit.overLimits',
                    'Over your GPU limits, so it waits held: {{reason}}',
                    { reason: verdict.reason }
                  )
                : translate(
                    'research.slurmSubmit.fitsLimits',
                    'Fits your GPU limits ({{used}} of {{max}} in use).',
                    { used: host.budget.usedGpus, max: host.budget.maxGpus }
                  )
              : translate('research.slurmSubmit.noLimits', 'No GPU limits are set for this host.')}
          </p>
        </div>
        {outcome ? (
          <p
            role={outcome.ok ? 'status' : 'alert'}
            className={outcome.ok ? 'sm:col-span-2' : 'text-destructive sm:col-span-2'}
          >
            {outcome.text}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose} disabled={busy !== null}>
          {translate('research.slurmSubmit.close', 'Close')}
        </Button>
        <Button
          variant="outline"
          onClick={() => void run(true)}
          disabled={busy !== null || (placementMode === 'auto' && !placement)}
        >
          {busy === 'check'
            ? translate('research.slurmSubmit.checking', 'Checking…')
            : translate('research.slurmSubmit.check', 'Check start time')}
        </Button>
        <Button
          onClick={() => void run(false)}
          disabled={busy !== null || (placementMode === 'auto' && !placement)}
        >
          {busy === 'submit'
            ? translate('research.slurmSubmit.submitting', 'Submitting…')
            : translate('research.slurmSubmit.submit', 'Submit job')}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

export function ResearchSlurmSubmitDialog({
  open,
  hosts,
  onClose,
  onSubmitted
}: {
  open: boolean
  hosts: readonly SlurmSubmitHost[]
  onClose: () => void
  onSubmitted: (targetId: string) => void
}): React.JSX.Element {
  const startHost = hosts[0]
  return (
    <Dialog open={open && Boolean(startHost)} onOpenChange={(next) => !next && onClose()}>
      {open && startHost ? (
        <SubmitDialogBody
          hosts={hosts}
          initialTargetId={startHost.targetId}
          onClose={onClose}
          onSubmitted={onSubmitted}
        />
      ) : null}
    </Dialog>
  )
}
