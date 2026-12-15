import { translate } from '@/i18n/i18n'
import type { ResearchFinding } from '../../../../shared/research/research-quality-findings'
import { comparisonRuleTitle } from './research-finding-comparison-titles'
import { localizedDuration, localizedOutcome, sentence } from './research-finding-outcome-text'

/** What a finding says in plain language: a title and an optional one-line summary. */
export type FindingPresentation = { title: string; summary: string | null }

const STALE_FOR = /has not been updated for (.+)$/u
const RECORDED_ON = /^Recorded on (\S+);/u
const NESTED_REPOSITORY = /nested repository (\S+) recorded/u
const RUN_COUNT = /^(\d+) Runs? /u
const SUPERSEDED_OUTCOME = /^(.*?); a later attempt/u

/** `finding.text` here already names Runs instead of `<experiment>/<run>`. */
export function ruleTitle(
  finding: ResearchFinding,
  run: string,
  names: readonly string[]
): FindingPresentation | null {
  const text = sentence(finding.text, names)
  switch (finding.check) {
    case 'run.failed':
      return text.startsWith('Cancelled')
        ? {
            title: translate(
              'research.notebook.finding.runCancelled',
              'Run {{run}} was cancelled',
              {
                run
              }
            ),
            summary: localizedOutcome(text)
          }
        : {
            title: translate('research.notebook.finding.runFailed', 'Run {{run}} failed', { run }),
            summary: localizedOutcome(text)
          }
    case 'run.superseded':
      return {
        title: translate(
          'research.notebook.finding.runSuperseded',
          'Run {{run}} was retried and a later attempt succeeded',
          { run }
        ),
        summary: translate(
          'research.notebook.finding.supersededSummary',
          '{{outcome}}; {{later}} has the same name and succeeded',
          {
            outcome: localizedOutcome(SUPERSEDED_OUTCOME.exec(text)?.[1] ?? text),
            later:
              names[1] ?? translate('research.notebook.finding.laterAttempt', 'the later attempt')
          }
        )
      }
    case 'run.foreign-host': {
      const host =
        RECORDED_ON.exec(finding.text)?.[1] ??
        translate('research.notebook.finding.anotherHost', 'another host')
      return {
        title: translate(
          'research.notebook.finding.foreignHost',
          "Run {{run}} was recorded on {{host}}; this host can't observe it",
          { run, host }
        ),
        summary: translate(
          'research.notebook.finding.foreignHostSummary',
          'Its folder, log and outputs stay on that machine. Refresh the records from there to see how it ended.'
        )
      }
    }
    case 'run.seed-split':
      return {
        title: translate(
          'research.notebook.finding.seedSplit',
          'Run {{run}} records seeds as splits',
          { run }
        ),
        summary: text
      }
    case 'repro.code-not-project': {
      const nested = NESTED_REPOSITORY.exec(finding.text)?.[1]
      const count = Number(RUN_COUNT.exec(finding.text)?.[1] ?? finding.runs.length)
      return {
        title: nested
          ? count === 1
            ? translate(
                'research.notebook.finding.nestedOne',
                "Run {{run}} recorded the commit of {{nested}}, not this project's",
                { run, nested }
              )
            : translate(
                'research.notebook.finding.nestedMany',
                "{{count}} Runs recorded the commit of {{nested}}, not this project's",
                { count, nested }
              )
          : count === 1
            ? translate(
                'research.notebook.finding.outsideHistoryOne',
                "Run {{run}} recorded a commit that is not in this project's history",
                { run }
              )
            : translate(
                'research.notebook.finding.outsideHistoryMany',
                "{{count}} Runs recorded a commit that is not in this project's history",
                { count }
              ),
        summary: nested
          ? translate(
              'research.notebook.finding.nestedSummary',
              'They launched inside that nested repository, so their project commit and uncommitted changes are unknown.'
            )
          : text
      }
    }
    case 'run.harness-exited':
      return {
        title: translate(
          'research.notebook.finding.harnessExited',
          'Run {{run}} is marked running, but its launcher exited',
          { run }
        ),
        summary: translate(
          'research.notebook.finding.harnessExitedSummary',
          'It will never record its own end. Mark it failed if it did not finish.'
        )
      }
    case 'run.stale': {
      const quiet = STALE_FOR.exec(finding.text)?.[1]
      return {
        title: translate('research.notebook.finding.stale', 'Run {{run}} stopped reporting', {
          run
        }),
        summary: quiet
          ? translate(
              'research.notebook.finding.staleSummary',
              'Marked running, but nothing was recorded for {{duration}}',
              { duration: localizedDuration(quiet) }
            )
          : text
      }
    }
    case 'run.no-metrics':
      return {
        title: translate('research.notebook.finding.noMetrics', 'Run {{run}} recorded no metrics', {
          run
        }),
        summary: text
      }
    case 'run.primary-metric-missing':
      return {
        title: translate(
          'research.notebook.finding.primaryMissing',
          'Run {{run}} has no values for the primary metric',
          { run }
        ),
        summary: text
      }
    case 'run.non-finite':
      return {
        title: translate(
          'research.notebook.finding.nonFinite',
          'Run {{run}} logged NaN or Infinity',
          { run }
        ),
        summary: text
      }
    case 'repro.commit-unknown':
      return {
        title: translate(
          'research.notebook.finding.commitUnknown',
          'No git commit is recorded for {{run}}',
          { run }
        ),
        summary: null
      }
    case 'repro.patch-truncated':
      return {
        title: translate(
          'research.notebook.finding.patchTruncated',
          'The code patch of {{run}} is incomplete',
          { run }
        ),
        summary: text
      }
    case 'repro.capture-not-at-launch':
      return {
        title: translate(
          'research.notebook.finding.captureLate',
          'The code of {{run}} was captured after launch',
          { run }
        ),
        summary: text
      }
    case 'repro.config-missing':
      return {
        title: translate(
          'research.notebook.finding.configMissing',
          'No config is saved with {{run}}',
          { run }
        ),
        summary: text
      }
    case 'repro.dirty-launch':
      return {
        title: translate(
          'research.notebook.finding.dirtyLaunch',
          'Run {{run}} launched with uncommitted changes',
          { run }
        ),
        summary: text
      }
    default:
      return comparisonRuleTitle(finding, run, names, text)
  }
}
