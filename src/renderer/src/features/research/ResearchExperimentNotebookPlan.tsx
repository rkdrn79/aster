import { useMemo, useState } from 'react'
import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchExperimentBrief } from '../../../../shared/research/research-experiment-brief'
import { experimentChatPrompt, experimentChatSkill } from './research-experiment-agent-chat'
import { ResearchExperimentChatButton } from './ResearchExperimentAgentPane'
import { ResearchExperimentBriefEditor } from './research-experiment-brief-editor'
import { briefBaselineChoices, briefIsEmpty } from './research-experiment-brief-form'
import { useHasNotebookDraft, writeNotebookDraft } from './research-notebook-draft'
import type { ExperimentWorkspace } from './research-experiment-workspace-state'
import { NotebookDraftNotice, NotebookSection } from './ResearchExperimentNotebookLayout'
import { PlannedRuns } from './ResearchExperimentNotebookPlannedRuns'

function metricText(metric: ResearchExperimentBrief['primaryMetric']): string | null {
  if (!metric) {
    return null
  }
  const name = metric.split ? `${metric.split} ${metric.name}` : metric.name
  const goal =
    metric.direction === 'maximize'
      ? translate('research.notebook.plan.goalHigher', '↑ higher is better')
      : translate('research.notebook.plan.goalLower', '↓ lower is better')
  return `${name} ${goal}`
}

function PlanFacts({
  brief,
  baselineName
}: {
  brief: ResearchExperimentBrief
  baselineName: string | null
}): React.JSX.Element {
  const evaluation = brief.evaluation
  const rows: { id: string; label: string; value: string | null; always?: boolean }[] = [
    {
      id: 'hypothesis',
      label: translate('research.notebook.plan.hypothesis', 'Hypothesis'),
      value: brief.hypothesis
    },
    {
      id: 'metric',
      label: translate('research.notebook.plan.metric', 'Metric'),
      value: metricText(brief.primaryMetric),
      always: true
    },
    {
      id: 'baseline',
      label: translate('research.notebook.plan.baseline', 'Baseline'),
      value: baselineName,
      always: true
    },
    {
      id: 'seeds',
      label: translate('research.notebook.plan.seeds', 'Seeds'),
      value: brief.minSeeds
        ? translate('research.notebook.plan.seedsAtLeast', 'at least {{min}} per configuration', {
            min: brief.minSeeds
          })
        : null
    },
    {
      id: 'evaluation',
      label: translate('research.notebook.plan.evaluation', 'Evaluation'),
      value: evaluation
        ? [evaluation.datasetId, evaluation.datasetRevision, evaluation.split]
            .filter(Boolean)
            .join(' · ')
        : null
    },
    {
      id: 'rubric',
      label: translate('research.notebook.plan.rubric', 'Rubric'),
      value: brief.rubric
    }
  ]
  return (
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
      {rows.map(({ id, label, value, always }) =>
        value || always ? (
          <div key={id} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={cn('min-w-0 break-words', !value && 'text-muted-foreground')}>
              {value ?? translate('research.notebook.plan.notSet', 'Not set')}
            </dd>
          </div>
        ) : null
      )}
    </dl>
  )
}

/** The question, how it is judged, and the Runs planned to answer it; edited inline. */
export function ResearchExperimentNotebookPlan({
  workspace
}: {
  workspace: ExperimentWorkspace
}): React.JSX.Element | null {
  const { experiment, document, runs, brief, scope } = workspace
  // Why the Experiment ID: switching Experiments must close an open form.
  const [editingId, setEditingId] = useState<string | null>(null)
  const hasDraft = useHasNotebookDraft('plan', experiment?.id ?? null)
  const baselines = useMemo(
    () =>
      experiment && document
        ? briefBaselineChoices(experiment, document.experiments, document.runs)
        : [],
    [document, experiment]
  )
  const metricNames = useMemo(
    () => [
      ...new Set(runs.flatMap((run) => run.metricSnapshot?.metrics.map((item) => item.name) ?? []))
    ],
    [runs]
  )
  if (!experiment) {
    return null
  }
  if (!scope) {
    return (
      <NotebookSection label={translate('research.notebook.plan.title', 'Plan')}>
        <p className="text-sm text-muted-foreground">
          {experiment.hostId !== 'local' && experiment.catalogSlug
            ? translate(
                'research.notebook.plan.remoteUnavailable',
                "Plans and quality checks are available for local projects with a research catalog. The experiment agent in Chat works with this server's catalog."
              )
            : translate(
                'research.notebook.plan.localOnly',
                'Plans, quality checks, and the experiment agent are available for local projects with a research catalog.'
              )}
        </p>
      </NotebookSection>
    )
  }
  if (!brief.available || !brief.loaded) {
    return (
      <NotebookSection label={translate('research.notebook.plan.title', 'Plan')}>
        <p className="text-sm text-muted-foreground">
          {brief.available
            ? translate('research.notebook.plan.reading', 'Reading the plan…')
            : translate('research.notebook.plan.reload', 'Reload Aster to read this plan.')}
        </p>
      </NotebookSection>
    )
  }
  const current = brief.brief
  const editing = editingId === experiment.id
  const empty = briefIsEmpty(current) && !workspace.proposals.proposals.length
  const baselineName = current?.baseline
    ? (baselines.find((item) => item.reference === current.baseline)?.name ?? current.baseline)
    : null
  const editButton = (
    <Button size="xs" variant="ghost" onClick={() => setEditingId(experiment.id)}>
      <Pencil aria-hidden />
      {translate('research.notebook.common.edit', 'Edit')}
    </Button>
  )
  return (
    <NotebookSection
      label={translate('research.notebook.plan.title', 'Plan')}
      action={editing || empty || hasDraft ? null : editButton}
    >
      {!editing && hasDraft ? (
        <NotebookDraftNotice
          label={translate('research.notebook.plan.unsaved', 'Unsaved plan changes')}
          onResume={() => setEditingId(experiment.id)}
          onDiscard={() => writeNotebookDraft('plan', experiment.id, null)}
        />
      ) : null}
      {editing ? (
        <ResearchExperimentBriefEditor
          key={experiment.id}
          experimentId={experiment.id}
          brief={current}
          baselines={baselines}
          metricNames={metricNames}
          onSave={async (patch) => {
            await brief.update(patch)
            setEditingId(null)
            workspace.afterBriefSaved(patch)
          }}
          onCancel={() => setEditingId(null)}
        />
      ) : empty ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {translate(
              'research.notebook.plan.emptyHint',
              'Decide the question, how to judge it, and the Runs that answer it. The experiment agent can draft this with you from the code and earlier Runs.'
            )}
          </p>
          <div className="flex items-center gap-2">
            <ResearchExperimentChatButton
              experiment={experiment}
              variant="default"
              build={(setup) => experimentChatPrompt('design', setup)}
              skill={experimentChatSkill('design')}
            >
              {translate('research.notebook.plan.designWithAgent', 'Design with the agent')}
            </ResearchExperimentChatButton>
            <Button size="xs" variant="ghost" onClick={() => setEditingId(experiment.id)}>
              {translate('research.notebook.plan.writePlan', 'Write plan')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {current && !briefIsEmpty(current) ? (
            <div className="space-y-2">
              <p
                className={cn(
                  'text-base',
                  current.question ? 'font-medium' : 'text-muted-foreground'
                )}
              >
                {current.question ??
                  translate('research.notebook.plan.noQuestion', 'No question yet')}
              </p>
              <PlanFacts brief={current} baselineName={baselineName} />
            </div>
          ) : null}
          <PlannedRuns workspace={workspace} />
        </div>
      )}
      {brief.error ? (
        <p role="alert" className="text-xs text-destructive">
          {brief.error}
        </p>
      ) : null}
    </NotebookSection>
  )
}
