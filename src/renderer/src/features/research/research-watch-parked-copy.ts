import { translate } from '@/i18n/i18n'
import type { ResearchWatchParkedRefusal } from '../../../../shared/research/research-watch-parked'

// The words for results kept while their chat was closed, shared by the chat card, the phone's
// Inbox sheet and the close-time toast, so the three say it the same way.

function jobsText(count: number): string {
  return count === 1
    ? translate('research.watchParked.jobs_one', '{{count}} job', { count })
    : translate('research.watchParked.jobs_other', '{{count}} jobs', { count })
}

function runsText(count: number): string {
  return count === 1
    ? translate('research.watchParked.runs_one', '{{count}} Run', { count })
    : translate('research.watchParked.runs_other', '{{count}} Runs', { count })
}

/** "3 jobs", "2 Runs", or "3 jobs and 2 Runs". */
export function researchWatchParkedWhat(jobs: number, runs: number): string {
  if (jobs && runs) {
    return translate('research.watchParked.both', '{{jobs}} and {{runs}}', {
      jobs: jobsText(jobs),
      runs: runsText(runs)
    })
  }
  return runs ? runsText(runs) : jobsText(jobs)
}

/** Why the results did not arrive, in one plain sentence. */
export function researchWatchParkedSummary(input: {
  chat: string | null
  jobs: number
  runs: number
  /** Said in the closed chat itself, after it was opened again some other way. */
  here?: boolean
}): string {
  const what = researchWatchParkedWhat(input.jobs, input.runs)
  if (input.here) {
    return translate(
      'research.watchParked.summaryHere',
      'This chat was closed, so the results of {{what}} were kept for it',
      { what }
    )
  }
  return input.chat
    ? translate(
        'research.watchParked.summaryNamed',
        'The chat ‘{{chat}}’ was closed, so the results of {{what}} could not reach it',
        { chat: input.chat, what }
      )
    : translate(
        'research.watchParked.summaryUnnamed',
        'A chat was closed, so the results of {{what}} could not reach it',
        { what }
      )
}

/** What a refused decision means for the person. */
export function researchWatchParkedRefusalText(reason: ResearchWatchParkedRefusal): string {
  switch (reason) {
    case 'nothing-waiting':
      return translate(
        'research.watchParked.nothingWaiting',
        'Nothing is waiting for that chat any more.'
      )
    case 'chat-gone':
      return translate(
        'research.watchParked.chatGone',
        'That chat can no longer be opened. Let this chat take over instead.'
      )
    case 'no-target':
      return translate(
        'research.watchParked.noTarget',
        'This chat cannot take over. Try from another chat of this project.'
      )
  }
}
