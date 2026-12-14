import { translate } from '@/i18n/i18n'
import {
  RESEARCH_WATCH_BATCH_LIMITS,
  type ResearchWatchWakeMode
} from '../../../../shared/research/research-watch-wake-mode'

export type ResearchWatchWakeOption = {
  value: ResearchWatchWakeMode
  label: string
  /** One line saying what Aster does in this mode. */
  hint: string
}

/** The "When jobs end" choices in menu order, batch first as it is the default. */
export function getResearchWatchWakeOptions(): readonly ResearchWatchWakeOption[] {
  return [
    {
      value: 'batch',
      label: translate('research.settings.watchWakeBatch', 'Batch wake-ups'),
      hint: translate(
        'research.settings.watchWakeBatchHint',
        'Jobs that end within {{value0}} minutes of each other wake a chat once, at most {{value1}} times an hour. What ended while Aster was off waits for you.',
        {
          value0: RESEARCH_WATCH_BATCH_LIMITS.windowMs / 60_000,
          value1: RESEARCH_WATCH_BATCH_LIMITS.maxWakeUpsPerHour
        }
      )
    },
    {
      value: 'immediate',
      label: translate('research.settings.watchWakeImmediate', 'Wake right away'),
      hint: translate(
        'research.settings.watchWakeImmediateHint',
        'Wakes the chat for each job the moment it ends, even if several end together.'
      )
    },
    {
      value: 'notify',
      label: translate('research.settings.watchWakeNotify', 'Only notify me'),
      hint: translate(
        'research.settings.watchWakeNotifyHint',
        'Sends a notification and never wakes an agent. You tell the chat yourself.'
      )
    }
  ]
}
