import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { relativePathInsideRoot } from '../../../../shared/cross-platform-path'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import type { ResearchRunManifest } from '../../../../shared/research/research-run-manifest'
import type { RunObservation } from './research-source-reader'
import {
  researchRunRemotePhaseLabel,
  researchRunRemoteRouteLabel
} from './research-run-remote-text'
import { formatRunDuration, researchRunStatusLabel } from './research-run-status-label'
import { EvidenceChip } from './EvidenceChip'
import { ResearchDetails } from './ResearchPageLayout'
import { ResearchRunPatchDialog } from './ResearchRunPatchDialog'

/** The harness records `agent.provider` from the agent's environment markers. */
const AGENT_PROVIDER_LABELS: Record<string, string> = {
  'claude-code': 'Claude',
  codex: 'Codex',
  'gemini-cli': 'Gemini'
}

function launchedBy(manifest: ResearchRunManifest | null): string | null {
  const provider = manifest?.agent?.provider
  return provider ? (AGENT_PROVIDER_LABELS[provider] ?? provider) : null
}

function jobStateLabel(state: NonNullable<ResearchRunManifest['job']>['state']): string {
  switch (state) {
    case 'pending':
      return translate('research.runInspector.details.jobState.pending', 'pending')
    case 'running':
      return translate('research.runInspector.details.jobState.running', 'running')
    case 'completed':
      return translate('research.runInspector.details.jobState.completed', 'completed')
    case 'failed':
      return translate('research.runInspector.details.jobState.failed', 'failed')
    case 'cancelled':
      return translate('research.runInspector.details.jobState.cancelled', 'cancelled')
    case 'timeout':
      return translate('research.runInspector.details.jobState.timeout', 'timeout')
    case 'out_of_memory':
      return translate('research.runInspector.details.jobState.outOfMemory', 'out of memory')
    case 'node_fail':
      return translate('research.runInspector.details.jobState.nodeFail', 'node fail')
    case 'preempted':
      return translate('research.runInspector.details.jobState.preempted', 'preempted')
    case 'unknown':
      return translate('research.runInspector.details.jobState.unknown', 'unknown')
  }
}

function slurmJob(manifest: ResearchRunManifest | null): string | null {
  const job = manifest?.job
  if (!job) {
    return null
  }
  const scheduler =
    job.scheduler === 'slurm'
      ? translate('research.runRemote.slurmJob', 'SLURM job {{id}}', { id: job.jobId })
      : translate('research.runInspector.details.job', 'Job {{id}}', { id: job.jobId })
  const where = [job.cluster, job.node].filter(Boolean).join(' · ')
  // Why no state: `run exec` saw the job running when it started; only tracking sees it end.
  return job.recordedBy === 'aster-harness'
    ? `${scheduler}${where ? ` · ${where}` : ''}`
    : `${scheduler} · ${jobStateLabel(job.state)}`
}

/** `Beta · Queued · SLURM job 4821`: where a Run sent to another server is, and how far. */
function remoteRunSummary(remote: NonNullable<ResearchRunManifest['remote']>): string {
  const job = remote.jobId
    ? remote.launcher === 'slurm'
      ? translate('research.runRemote.slurmJob', 'SLURM job {{id}}', { id: remote.jobId })
      : translate('research.runRemote.job', 'job {{id}}', { id: remote.jobId })
    : null
  return [remote.server, researchRunRemotePhaseLabel(remote.phase), job].filter(Boolean).join(' · ')
}

/**
 * The big files a remote Run left on its server, as `path@server`. They stay there, so each is
 * only named: Aster copies the small results back and offers no download of these.
 */
function remoteArtifacts(artifacts: readonly string[]): React.ReactNode {
  return (
    <ul className="space-y-0.5">
      {artifacts.map((artifact) => (
        <li key={artifact} className="font-mono">
          {artifact}
        </li>
      ))}
    </ul>
  )
}

/** `third_party/lewam at 83c4703`: repositories other than the project's the cwd sat in. */
function nestedCode(manifest: ResearchRunManifest | null): string | null {
  const nested = manifest?.code?.nested ?? []
  return nested.length
    ? nested
        .map((repository) => {
          const at = translate('research.runInspector.details.nestedAt', '{{path}} at {{commit}}', {
            path: repository.path,
            commit:
              repository.commit?.slice(0, 7) ??
              translate('research.runInspector.details.nestedNoCommit', 'no commit')
          })
          return repository.dirty
            ? translate(
                'research.runInspector.details.nestedDirty',
                '{{base}} + uncommitted changes',
                {
                  base: at
                }
              )
            : at
        })
        .join(', ')
    : null
}

/** What `launchCodeEvidence` says for the Run's records, in the person's language. */
function launchCodeText(manifest: ResearchRunManifest | null): string {
  const code = manifest?.code
  if (code?.capturePhase !== 'at_launch' || !code.commit) {
    return translate('research.runInspector.details.unknown', 'unknown')
  }
  const commit = /^[0-9a-f]{12,}$/i.test(code.commit) ? code.commit.slice(0, 7) : code.commit
  if (!code.dirty) {
    return commit
  }
  return code.patch
    ? translate('research.runInspector.details.codeDirty', '{{commit}} + uncommitted changes', {
        commit
      })
    : translate(
        'research.runInspector.details.codeDirtyUnsaved',
        '{{commit}} + uncommitted changes (not saved)',
        { commit }
      )
}

/** `2026-12-14 09:30 · x-axis step · last line incomplete`: when the metrics file was last read. */
function lastReadText(observation: RunObservation): string {
  const read = translate(
    'research.runInspector.details.lastReadAxis',
    '{{time}} · x-axis {{axis}}',
    {
      time: new Date(observation.observedAt).toLocaleString(getIntlLocale()),
      axis: observation.xLabel
    }
  )
  return observation.incompleteLastLine
    ? translate(
        'research.runInspector.details.lastReadIncomplete',
        '{{read}} · last line incomplete',
        {
          read
        }
      )
    : read
}

/** Names a Run file by its place in the project; the full path stays on hover. */
function projectFile(run: ResearchRunRecord, path: string | null | undefined): React.ReactNode {
  if (!path) {
    return null
  }
  return <span title={path}>{relativePathInsideRoot(run.workspacePath, path) || path}</span>
}

/** One Run's files and provenance, kept out of the way until asked for. */
export function ResearchRunDetails({
  run,
  manifest,
  observation,
  durationMs,
  stage
}: {
  run: ResearchRunRecord
  manifest: ResearchRunManifest | null
  observation: RunObservation | null
  durationMs: number | null
  /** What the Run's records prove; a Run sent elsewhere reports it through the sync. */
  stage?: string
}): React.JSX.Element {
  const [patchOpen, setPatchOpen] = useState(false)
  const dataset = manifest?.evaluation?.datasetId
  const datasetVersion = manifest?.evaluation?.datasetRevision
  const launch = manifest?.launch
  const code = manifest?.code
  // Why the name check: the patch is read beside run.json, so only a plain file name is followed.
  const patchFile =
    code?.capturePhase === 'at_launch' && code.dirty && code.patch && /^[\w.-]+$/.test(code.patch)
      ? code.patch
      : null
  const commit = code?.commit ? code.commit.slice(0, 7) : null
  const remote = manifest?.remote
  const artifacts = remote?.artifacts ?? []
  const rows: [string, React.ReactNode][] = [
    [translate('research.runInspector.details.launchedBy', 'Launched by'), launchedBy(manifest)],
    [
      translate('research.runInspector.details.command', 'Command'),
      manifest?.command ? (
        <span key="command" className="font-mono">
          {manifest.command}
        </span>
      ) : null
    ],
    [translate('research.runInspector.details.host', 'Host'), launch?.host],
    [
      translate('research.runRemote.sentTo', 'Sent to'),
      remote ? (
        <span key="remote" className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
          {remoteRunSummary(remote)}
          <EvidenceChip phase="Run" stage={stage} />
        </span>
      ) : null
    ],
    [
      translate('research.runRemote.route', 'Route'),
      remote ? researchRunRemoteRouteLabel(remote.route) : null
    ],
    [
      remote?.phase === 'failed-to-start'
        ? translate('research.runRemote.failedReason', 'Why it could not start')
        : translate('research.runRemote.problem', 'Remote problem'),
      remote?.error ?? null
    ],
    [
      translate('research.runRemote.syncedAt', 'Results copied back'),
      remote?.syncedAt ? new Date(remote.syncedAt).toLocaleString(getIntlLocale()) : null
    ],
    [
      remote
        ? translate('research.runRemote.artifacts', 'Left on {{server}}', { server: remote.server })
        : '',
      artifacts.length && remote ? remoteArtifacts(artifacts) : null
    ],
    [
      translate('research.runInspector.details.started', 'Started'),
      launch?.startedAt ? new Date(launch.startedAt).toLocaleString(getIntlLocale()) : null
    ],
    [
      translate('research.runInspector.details.duration', 'Duration'),
      durationMs !== null ? formatRunDuration(durationMs) : null
    ],
    [
      translate('research.runInspector.details.codeAtLaunch', 'Code at launch'),
      <span key="code" className="inline-flex flex-wrap items-baseline gap-x-2">
        {launchCodeText(manifest)}
        {patchFile ? (
          <Button variant="link" size="xs" onClick={() => setPatchOpen(true)}>
            {translate('research.runInspector.details.viewPatch', 'View patch')}
          </Button>
        ) : null}
      </span>
    ],
    [
      translate('research.runInspector.details.nestedRepository', 'Nested repository'),
      nestedCode(manifest)
    ],
    [translate('research.runInspector.details.scheduler', 'Scheduler'), slurmJob(manifest)],
    [
      translate('research.runInspector.details.metricsFile', 'Metrics file'),
      projectFile(run, run.sourcePath)
    ],
    [translate('research.runInspector.details.log', 'Log'), projectFile(run, run.logPath)],
    [translate('research.runInspector.details.config', 'Config'), projectFile(run, run.configPath)],
    [
      translate('research.runInspector.details.outputs', 'Outputs'),
      projectFile(run, run.outputsPath)
    ],
    [
      'run.json',
      projectFile(run, run.manifestPath) ??
        translate('research.runInspector.details.notAttached', 'Not attached')
    ],
    [
      translate('research.runInspector.details.dataset', 'Dataset'),
      dataset
        ? `${dataset}${datasetVersion ? ` @ ${datasetVersion}` : ''}`
        : translate('research.runInspector.details.unknown', 'unknown')
    ],
    [
      translate('research.runInspector.details.runJsonStatus', 'run.json status'),
      manifest?.execution
        ? `${researchRunStatusLabel(manifest.execution.state)} · ${new Date(manifest.execution.observedAt).toLocaleString(getIntlLocale())}`
        : null
    ],
    [
      translate('research.runInspector.details.lastRead', 'Last read'),
      observation ? lastReadText(observation) : null
    ],
    [
      translate('research.runInspector.details.replacementCheck', 'Replacement check'),
      run.sourceAnchor
        ? null
        : translate(
            'research.runInspector.details.replacementUnavailable',
            'Not available for this run'
          )
    ]
  ]
  return (
    <>
      <ResearchDetails
        summary={translate('research.runInspector.details.summary', 'Details')}
        rows={rows.filter((row) => Boolean(row[1]))}
      />
      {patchFile ? (
        <ResearchRunPatchDialog
          run={run}
          patchFile={patchFile}
          commit={commit}
          open={patchOpen}
          onClose={() => setPatchOpen(false)}
        />
      ) : null}
    </>
  )
}
