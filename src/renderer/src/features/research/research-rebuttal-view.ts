import { getIntlLocale, translate } from '@/i18n/i18n'
import type { RebuttalBundle } from '../../../../research-harness/research-rebuttal-model.mjs'
import {
  assembleAllReplies,
  clusterReviewers
} from '../../../../research-harness/research-rebuttal-assemble.mjs'
import { predictionIsStale } from '../../../../research-harness/research-rebuttal-records.mjs'
import { rebuttalCharLimits } from '../../../../research-harness/research-rebuttal-venues.mjs'
import type { RebuttalPrediction } from '../../../../research-harness/research-rebuttal-records.mjs'
import {
  reviewerAnswers,
  reviewerRounds,
  type RebuttalAnswer
} from '../../../../shared/research/worker-prompts/rebuttal-reviewer-prompts'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'

export { reviewerAnswers, reviewerRounds }
export type { RebuttalAnswer }

export type ReviewerProgress = {
  total: number
  drafted: number
  ready: number
  chars: number
  /** Null on a one-page-PDF venue: no character limit. */
  limit: number | null
  perComment: boolean
  over: boolean
  waiting: number
  predictionsOpen: number
  predictionsStale: number
}

function answersOf(bundle: RebuttalBundle, reviewerId: string): RebuttalAnswer[] {
  return reviewerRounds(bundle, reviewerId).flatMap((round) =>
    reviewerAnswers(bundle, reviewerId, round)
  )
}

/** Where a reviewer stands: how many answers are written and ready, and how much of the limit. */
export function reviewerProgress(snapshot: RebuttalSnapshot, reviewerId: string): ReviewerProgress {
  const { bundle } = snapshot
  const answers = answersOf(bundle, reviewerId)
  const replies = assembleAllReplies(bundle).filter((reply) => reply.reviewer === reviewerId)
  const first = replies.find((reply) => reply.round === 1)
  const rule = rebuttalCharLimits(bundle.meta).reply
  const slots = new Set(answers.flatMap((answer) => (answer.cluster ? [answer.cluster.id] : [])))
  const open = snapshot.predictions.filter(
    (prediction) => prediction.reviewer === reviewerId && prediction.status === 'open'
  )
  return {
    total: answers.length,
    drafted: answers.filter((answer) => answer.cluster?.response.trim()).length,
    ready: answers.filter((answer) => answer.cluster?.status === 'done').length,
    chars: first?.chars ?? 0,
    limit: first ? first.limit : rule.limit,
    perComment: rule.perComment,
    over: replies.some((reply) => reply.over),
    waiting: snapshot.proposals.filter((proposal) => !proposal.applied && slots.has(proposal.slot))
      .length,
    predictionsOpen: open.length,
    predictionsStale: open.filter((prediction) => predictionIsStale(bundle, prediction)).length
  }
}

/** Other reviewers who raised the same concern as this answer. */
export function sharedWith(bundle: RebuttalBundle, answer: RebuttalAnswer, reviewerId: string) {
  if (!answer.cluster) {
    return []
  }
  const reviewers = clusterReviewers(bundle).get(answer.cluster.id) ?? []
  return reviewers.filter((id) => id !== reviewerId)
}

/** Open predictions that came from this reviewer, newest batch's items first by likelihood. */
export function openPredictions(
  snapshot: RebuttalSnapshot,
  reviewerId: string
): RebuttalPrediction[] {
  const weight = { high: 0, medium: 1, low: 2 }
  return snapshot.predictions
    .filter(
      (prediction) =>
        prediction.reviewer === reviewerId &&
        (prediction.status === 'open' || prediction.status === 'handed-off')
    )
    .sort((left, right) => weight[left.likelihood] - weight[right.likelihood])
}

/**
 * How a kept version describes itself, in the UI language. The stored text stays English (it is
 * written to the record); only the lines Aster itself writes are translated, the rest show as is.
 */
export function rebuttalVersionLabel(what: string): string {
  const exact: Record<string, () => string> = {
    'Before you edited': () =>
      translate('research.rebuttal.versionWhat.beforeYouEdited', 'Before you edited'),
    'Accepted agent change': () =>
      translate('research.rebuttal.versionWhat.acceptedChange', 'Accepted agent change'),
    'Undone agent edit': () =>
      translate('research.rebuttal.versionWhat.undoneEdit', 'Undone agent edit'),
    'Discarded suggestion': () =>
      translate('research.rebuttal.versionWhat.discarded', 'Discarded suggestion'),
    'Before restoring an earlier version': () =>
      translate(
        'research.rebuttal.versionWhat.beforeRestoring',
        'Before restoring an earlier version'
      ),
    'Undone regroup': () =>
      translate('research.rebuttal.versionWhat.undoneRegroup', 'Undone regroup'),
    'Your text, before the agent passage': () =>
      translate(
        'research.rebuttal.versionWhat.beforePassage',
        'Your text, before the agent passage'
      ),
    'Replaced by a newer suggestion': () =>
      translate('research.rebuttal.versionWhat.replaced', 'Replaced by a newer suggestion'),
    'Before the agent edit': () =>
      translate('research.rebuttal.versionWhat.beforeAgentEdit', 'Before the agent edit'),
    'Agent draft': () => translate('research.rebuttal.versionWhat.agentDraft', 'Agent draft'),
    'Agent edit': () => translate('research.rebuttal.versionWhat.agentEdit', 'Agent edit'),
    'Before the regroup': () =>
      translate('research.rebuttal.versionWhat.beforeRegroup', 'Before the regroup'),
    'Agent reply for the regrouped concerns': () =>
      translate(
        'research.rebuttal.versionWhat.regroupReply',
        'Agent reply for the regrouped concerns'
      ),
    'Suggestion set aside by a regroup': () =>
      translate('research.rebuttal.versionWhat.setAside', 'Suggestion set aside by a regroup')
  }
  if (Object.hasOwn(exact, what)) {
    return exact[what]()
  }
  const prefixed: [RegExp, (match: RegExpMatchArray) => string][] = [
    [
      /^Before accepting: (.*)$/s,
      (match) =>
        translate(
          'research.rebuttal.versionWhat.beforeAccepting',
          'Before accepting: {{request}}',
          {
            request:
              match[1] === 'agent change'
                ? translate('research.rebuttal.versionWhat.agentChange', 'agent change')
                : match[1]
          }
        )
    ],
    [
      /^Accepted: (.*)$/s,
      (match) =>
        translate('research.rebuttal.versionWhat.accepted', 'Accepted: {{request}}', {
          request: match[1]
        })
    ],
    [
      /^Restored: (.*)$/s,
      (match) =>
        translate('research.rebuttal.versionWhat.restored', 'Restored: {{what}}', {
          what:
            match[1] === 'earlier version'
              ? translate('research.rebuttal.versionWhat.earlierVersion', 'earlier version')
              : rebuttalVersionLabel(match[1])
        })
    ],
    [
      /^What you typed for (.+) while it was regrouped$/s,
      (match) =>
        translate(
          'research.rebuttal.versionWhat.typedWhileRegrouped',
          'What you typed for {{slot}} while it was regrouped',
          { slot: match[1] }
        )
    ],
    [
      /^Agent edit: (.*)$/s,
      (match) =>
        translate('research.rebuttal.versionWhat.agentEditRequest', 'Agent edit: {{request}}', {
          request: match[1]
        })
    ],
    [
      /^(.+)'s reply before it moved into (.+)$/s,
      (match) =>
        translate(
          'research.rebuttal.versionWhat.beforeMove',
          "{{from}}'s reply before it moved into {{into}}",
          { from: match[1], into: match[2] }
        )
    ],
    [
      /^Joined replies of (.+)$/s,
      (match) =>
        translate('research.rebuttal.versionWhat.joined', 'Joined replies of {{ids}}', {
          ids: match[1]
        })
    ]
  ]
  for (const [pattern, build] of prefixed) {
    const match = what.match(pattern)
    if (match) {
      return build(match)
    }
  }
  return what
}

export function historyTimeText(at: string, now = Date.now()): string {
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) {
    return ''
  }
  const minutes = Math.round((now - when.getTime()) / 60_000)
  if (minutes < 1) {
    return translate('research.rebuttal.time.justNow', 'just now')
  }
  if (minutes < 60) {
    return translate('research.rebuttal.time.minutesAgo', '{{count}} min ago', { count: minutes })
  }
  // Why the UI locale: the clock and the month read in the app's language, not the system's.
  const locale = getIntlLocale()
  const time = when.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  return new Date(now).toDateString() === when.toDateString()
    ? time
    : `${when.toLocaleDateString(locale, { month: 'short', day: 'numeric' })}, ${time}`
}
