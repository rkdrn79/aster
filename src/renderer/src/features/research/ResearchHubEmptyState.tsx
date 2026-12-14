import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  readNativeChatDraftCache,
  writeNativeChatDraftCache
} from '@/components/native-chat/native-chat-draft-cache'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/native-chat-composer-draft-store'
import { translate } from '@/i18n/i18n'
import type { ResearchDocument } from '../../../../shared/research/research-records'
import {
  emptyResearchHomeActivity,
  researchHomeNeedsYou,
  researchHomeProjectKey,
  type ResearchHomeActivity
} from './research-home-activity'
import type { ResearchHomeProject } from './research-home-projects'
import { useResearchRecords } from './research-records-store'
import { useResearchHomeActivity } from './use-research-home-activity'
import { ResearchProjectMonogram } from './ResearchProjectMonogram'

export type ResearchHubStarter = { id: string; label: string; prompt: string }

/** The project's Runs, as the records list them; a project with none has nothing to summarize. */
function projectRunCount(records: ResearchDocument | null, project: ResearchHomeProject): number {
  if (!records) {
    return 0
  }
  const experiments = new Set(
    records.experiments
      .filter(
        (experiment) =>
          !experiment.archived && researchHomeProjectKey(experiment, [project]) === project.key
      )
      .map((experiment) => experiment.id)
  )
  return records.runs.filter((run) => experiments.has(run.experimentId)).length
}

/**
 * Three or four things to ask first, drawn from what the project holds: its Runs when it has
 * some, the next experiment, the method section, and what needs the person when anything does.
 */
export function researchHubStarters(facts: {
  runs: number
  experiments: number
  needsYou: number
}): ResearchHubStarter[] {
  const starters: ResearchHubStarter[] = []
  if (facts.runs > 0) {
    starters.push({
      id: 'runs',
      label: translate('research.hub.starter.runs', 'Summarize the latest Runs'),
      prompt: translate(
        'research.hub.starter.runsPrompt',
        'Summarize the latest Runs in this project: what finished, how they compare with the baseline, and anything that looks off.'
      )
    })
  }
  starters.push({
    id: 'plan',
    label:
      facts.experiments > 0
        ? translate('research.hub.starter.plan', 'Plan the next experiment')
        : translate('research.hub.starter.planFirst', 'Plan the first experiment'),
    prompt: translate(
      'research.hub.starter.planPrompt',
      'Plan the next experiment for this project: the question it answers, the baseline, the Runs to launch, and the result that would change our plan.'
    )
  })
  starters.push({
    id: 'method',
    label: translate('research.hub.starter.method', 'Draft the method section'),
    prompt: translate(
      'research.hub.starter.methodPrompt',
      "Draft the method section from this project's code and records. Mark anything you could not trace to a Run or a file."
    )
  })
  if (facts.needsYou > 0) {
    starters.push({
      id: 'needs-you',
      label: translate('research.hub.starter.needsYou', 'Review what needs you ({{count}})', {
        count: facts.needsYou
      }),
      prompt: translate(
        'research.hub.starter.needsYouPrompt',
        'Go through what needs me in this project, the failed or stalled Runs and open decisions, and suggest what to do with each.'
      )
    })
  }
  return starters
}

/** One line of what the project holds: "4 Experiments · 1 running · 2 need you". */
function researchHubFacts(activity: ResearchHomeActivity): string {
  const needsYou = researchHomeNeedsYou(activity)
  const parts = [
    activity.experiments > 0
      ? translate('research.hub.facts.experiments', '{{count}} Experiments', {
          count: activity.experiments,
          defaultValue_one: '{{count}} Experiment'
        })
      : translate('research.hub.facts.noExperiments', 'No Experiments yet'),
    activity.running > 0
      ? translate('research.hub.facts.running', '{{count}} running', { count: activity.running })
      : null,
    needsYou > 0
      ? translate('research.hub.facts.needsYou', '{{count}} need you', { count: needsYou })
      : null
  ]
  return parts.filter((part): part is string => part !== null).join(' · ')
}

/** Puts a starter in the composer, after anything already typed; it is not sent. */
export function fillResearchHubComposer(sessionId: string, prompt: string): void {
  const scope = structuredAgentSessionDraftScopeKey(sessionId)
  const current = readNativeChatDraftCache(scope)
  writeNativeChatDraftCache(scope, current.trim() ? `${current.trimEnd()}\n\n${prompt}` : prompt)
}

/**
 * A new hub chat, before its first message: the project it talks about, what that project holds,
 * and starters that fill the composer. Nothing is sent until the person sends it.
 */
export function ResearchHubEmptyState({
  project,
  sessionId,
  onFilled
}: {
  project: ResearchHomeProject
  sessionId: string
  /** After a starter is in the composer, so the hub can put the caret there. */
  onFilled: () => void
}): React.JSX.Element {
  useTranslation()
  const projects = useMemo(() => [project], [project])
  const activity = useResearchHomeActivity(projects).get(project.key) ?? emptyResearchHomeActivity()
  const records = useResearchRecords((state) => state.document)
  const runs = projectRunCount(records, project)
  const starters = researchHubStarters({
    runs,
    experiments: activity.experiments,
    needsYou: researchHomeNeedsYou(activity)
  })
  return (
    <div
      data-research-hub-empty=""
      className="flex h-full w-full flex-col items-center justify-center p-6"
    >
      <div className="flex w-full max-w-md flex-col gap-5">
        <div className="flex items-center gap-3">
          <ResearchProjectMonogram
            name={project.name}
            color={project.badgeColor}
            className="size-8 rounded-lg text-xs"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-chat-foreground-strong">
              {project.name}
            </p>
            <p className="truncate text-xs text-chat-foreground-faint tabular-nums">
              {researchHubFacts(activity)}
            </p>
          </div>
        </div>
        <p className="text-[13px] text-chat-foreground-faint">
          {translate(
            'research.hub.empty.lead',
            'Ask the research agent about this project. It reads the records and the code here.'
          )}
        </p>
        <div
          role="group"
          aria-label={translate('research.hub.empty.starters', 'Starters')}
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          {starters.map((starter) => (
            <button
              key={starter.id}
              type="button"
              data-research-hub-starter={starter.id}
              title={starter.prompt}
              className="rounded-lg border border-border px-3 py-2 text-left text-[13px] text-chat-foreground transition-colors duration-(--duration-fast) ease-out-quint outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                fillResearchHubComposer(sessionId, starter.prompt)
                onFilled()
              }}
            >
              {starter.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
