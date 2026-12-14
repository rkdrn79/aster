// The chip row's words, said in the reader's language; counts use the catalog's plural forms.

import { translate } from '@/i18n/i18n'
import type { WorkerChip, WorkerState } from './native-chat-worker-chips'

export function workerChipLabel(chip: WorkerChip): string {
  const { count } = chip
  switch (chip.kind) {
    case 'subagents':
      return translate('components.native-chat.workers.chip.subagents', '{{count}} subagents', {
        count,
        defaultValue_one: '{{count}} subagent'
      })
    case 'tasks':
      if (count === 0) {
        return translate('components.native-chat.workers.chip.tasksUnknown', 'Background tasks')
      }
      return chip.atLeast
        ? translate(
            'components.native-chat.workers.chip.tasksAtLeast',
            '{{count}}+ background tasks',
            {
              count
            }
          )
        : translate('components.native-chat.workers.chip.tasks', '{{count}} background tasks', {
            count,
            defaultValue_one: '{{count}} background task'
          })
    case 'watches':
      return translate('components.native-chat.workers.chip.watches', '{{count}} watches', {
        count,
        defaultValue_one: '{{count}} watch'
      })
  }
}

/** `2 subagents · 1 background task · 1 watch`, for the row's accessible name. */
export function workerChipsSummary(chips: readonly WorkerChip[]): string {
  return chips.map(workerChipLabel).join(' · ')
}

export function workerStateWord(state: WorkerState): string {
  switch (state) {
    case 'working':
      return translate('components.native-chat.workers.state.working', 'Working')
    case 'waiting':
      return translate('components.native-chat.workers.state.waiting', 'Needs input')
    case 'failed':
      return translate('components.native-chat.workers.state.failed', 'Failed')
    case 'done':
      return translate('components.native-chat.workers.state.done', 'Done')
  }
}
