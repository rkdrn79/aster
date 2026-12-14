import { translate } from '@/i18n/i18n'
import type {
  ResearchTreeExperiment,
  ResearchTreeExperimentStatus,
  ResearchTreeTerminalTask
} from './research-sidebar-tree-types'

/** The status a row shows: the one read from findings and Runs, else the Run catalog's "running". */
export function researchExperimentStatus(
  experiment: Pick<ResearchTreeExperiment, 'status' | 'running'>
): ResearchTreeExperimentStatus {
  return experiment.status ?? { state: experiment.running ? 'running' : null, needsYou: 0 }
}

/** The words for an Experiment's dot, which a sighted person reads from its colour. */
export function researchExperimentStateLabel(status: ResearchTreeExperimentStatus): string | null {
  switch (status.state) {
    case 'failed':
      return translate('research.tree.state.failed', 'Failed run')
    case 'needs-you':
      return translate('research.tree.needsYou', '{{count}} need you', { count: status.needsYou })
    case 'running':
      return translate('research.tree.state.running', 'Running')
    case null:
      return null
  }
}

/** What a screen reader says for an Experiment row: its name, what it is, how it is doing, Runs. */
export function researchExperimentRowLabel(experiment: ResearchTreeExperiment): string {
  const state = researchExperimentStateLabel(researchExperimentStatus(experiment))
  return [
    experiment.name,
    experiment.archived ? translate('research.tree.archived', 'Archived') : null,
    state,
    researchTreeCountLabel('runs', experiment.runs)
  ]
    .filter((part): part is string => part !== null)
    .join(', ')
}

export function researchTerminalPhaseLabel(phase: ResearchTreeTerminalTask['phase']): string {
  switch (phase) {
    case 'running':
      return translate('research.tree.state.running', 'Running')
    case 'attention':
      return translate('research.tree.state.attention', 'Needs input')
    case 'failed':
      return translate('research.tree.state.taskFailed', 'Failed')
    case 'done':
      return translate('research.tree.state.done', 'Done')
  }
}

/** What a group row's number counts, said in its tooltip and to a screen reader. */
export function researchTreeCountLabel(
  kind: 'chats' | 'experiments' | 'runs',
  count: number
): string {
  switch (kind) {
    case 'chats':
      return translate('research.tree.chatCount', '{{count}} chats', {
        count,
        defaultValue_one: '{{count}} chat'
      })
    case 'experiments':
      return translate('research.tree.experimentCount', '{{count}} Experiments', {
        count,
        defaultValue_one: '{{count}} Experiment'
      })
    case 'runs':
      return translate('research.tree.runCount', '{{count}} Runs', {
        count,
        defaultValue_one: '{{count}} Run'
      })
  }
}
