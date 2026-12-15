import { translate } from '@/i18n/i18n'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import type { ResearchRunManifest } from '../../../../shared/research/research-run-manifest'
import type { ResearchHarnessRunStatus } from '../../../../shared/research/research-harness-results'
import type { ResearchRunRemote } from '../../../../shared/research/research-remote-run'

/** How a Run's recorded status reads to a researcher. */
export function researchRunStatusLabel(execution: ResearchRunRecord['execution']): string {
  switch (execution) {
    case 'unknown':
      return translate('research.runStatus.unknown', 'Status unknown')
    case 'running':
      return translate('research.runStatus.running', 'Running')
    case 'succeeded':
      return translate('research.runStatus.succeeded', 'Succeeded')
    case 'failed':
      return translate('research.runStatus.failed', 'Failed')
    case 'cancelled':
      return translate('research.runStatus.cancelled', 'Cancelled')
  }
}

/** Where a Run sent to another server is: its name, how far the launch got, and the way it went. */
export type ResearchRunRemoteFacts = Pick<ResearchRunRemote, 'server' | 'phase' | 'route'>

/** The facts a row needs from run.json's `remote` block; the route only when it names one. */
export function remoteRunFacts(
  remote: Pick<ResearchRunRemote, 'server' | 'phase' | 'route'>
): ResearchRunRemoteFacts {
  return remote.route
    ? { server: remote.server, phase: remote.phase, route: remote.route }
    : { server: remote.server, phase: remote.phase }
}

/** What a launcher recorded about a Run's process, from run.json or the harness. */
export type ResearchRunStatusFacts = {
  state: ResearchRunRecord['execution']
  exitCode?: number | null
  startedAt?: string | null
  durationMs?: number | null
  signal?: string | null
  /** Same-host check of the launcher process; `exited` means nobody will record the end. */
  liveness?: ResearchHarnessRunStatus['liveness']
  /** The host that recorded a Run this host cannot observe; it is never polled as live. */
  recordedOn?: string | null
  /** Set when the Run was sent to another server; a Run kept at home has none. */
  remote?: ResearchRunRemoteFacts | null
  /** What the Run's records prove (`measured`, `verified`, ...); absent from older harnesses. */
  stage?: string
}

export type ResearchRunStatusTone = ResearchRunRecord['execution'] | 'stalled'

/** `45s`, `3m 20s`, `2h 5m`; coarse drops seconds past the first minute for live counters. */
export function formatRunDuration(milliseconds: number, coarse = false): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  if (seconds < 60) {
    return `${seconds}s`
  }
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) {
    return coarse || seconds % 60 === 0 ? `${minutes}m` : `${minutes}m ${seconds % 60}s`
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    return minutes % 60 === 0 ? `${hours}h` : `${hours}h ${minutes % 60}m`
  }
  const days = Math.floor(hours / 24)
  return hours % 24 === 0 ? `${days}d` : `${days}d ${hours % 24}h`
}

/** A calm one-line status such as `Running · 12m` or `Failed · exit 1`. */
export function researchRunStatusSummary(
  facts: ResearchRunStatusFacts,
  now: number
): { label: string; tone: ResearchRunStatusTone } {
  const { state } = facts
  if (state === 'running') {
    if (facts.liveness === 'exited') {
      return {
        label: translate('research.runStatus.launcherExited', 'Running · launcher exited'),
        tone: 'stalled'
      }
    }
    if (facts.recordedOn) {
      return {
        label: translate(
          'research.runStatus.lastRecordedRunning',
          'Last recorded running on {{host}}',
          {
            host: facts.recordedOn
          }
        ),
        tone: 'stalled'
      }
    }
    const started = facts.startedAt ? Date.parse(facts.startedAt) : Number.NaN
    return {
      label: Number.isFinite(started)
        ? translate('research.runStatus.runningFor', 'Running · {{duration}}', {
            duration: formatRunDuration(now - started, true)
          })
        : researchRunStatusLabel('running'),
      tone: 'running'
    }
  }
  if (state === 'succeeded') {
    return {
      label:
        typeof facts.durationMs === 'number'
          ? translate('research.runStatus.succeededIn', 'Succeeded · {{duration}}', {
              duration: formatRunDuration(facts.durationMs)
            })
          : researchRunStatusLabel('succeeded'),
      tone: 'succeeded'
    }
  }
  if (state === 'failed') {
    const detail =
      typeof facts.exitCode === 'number'
        ? translate('research.runStatus.exitCode', 'exit {{code}}', { code: facts.exitCode })
        : facts.signal
          ? facts.signal
          : null
    return {
      label: detail
        ? translate('research.runStatus.failedWith', 'Failed · {{detail}}', { detail })
        : researchRunStatusLabel('failed'),
      tone: 'failed'
    }
  }
  return { label: researchRunStatusLabel(state), tone: state }
}

export function runStatusFactsFromManifest(manifest: ResearchRunManifest): ResearchRunStatusFacts {
  const launch = manifest.launch
  const started = launch?.startedAt ? Date.parse(launch.startedAt) : Number.NaN
  const finished = launch?.finishedAt ? Date.parse(launch.finishedAt) : Number.NaN
  return {
    state: manifest.execution?.state ?? 'unknown',
    exitCode: manifest.execution?.exitCode ?? null,
    startedAt: launch?.startedAt ?? null,
    durationMs:
      launch?.durationMs ??
      (Number.isFinite(started) && Number.isFinite(finished) ? finished - started : null),
    signal: launch?.signal ?? null,
    ...(manifest.remote ? { remote: remoteRunFacts(manifest.remote) } : {})
  }
}

/** Adds where a Run was sent, and the way it went, when run.json says so and the facts do not. */
export function withRemoteRun(
  facts: ResearchRunStatusFacts,
  manifest: Pick<ResearchRunManifest, 'remote'> | null | undefined
): ResearchRunStatusFacts {
  const recorded = manifest?.remote
  if (!recorded) {
    return facts
  }
  if (!facts.remote) {
    return { ...facts, remote: remoteRunFacts(recorded) }
  }
  // Why: a harness read may not carry the route yet; run.json names it.
  return !facts.remote.route && recorded.route
    ? { ...facts, remote: { ...facts.remote, route: recorded.route } }
    : facts
}

/** Live facts win unless the researcher set the status by hand. */
export function effectiveRunStatusFacts(
  run: Pick<ResearchRunRecord, 'execution' | 'reportedBy'>,
  live: ResearchRunStatusFacts | null | undefined
): ResearchRunStatusFacts {
  if (live && run.reportedBy !== 'user') {
    return live
  }
  // Why the stage survives a hand-set status: it comes from the records, not from the status.
  return live?.stage ? { state: run.execution, stage: live.stage } : { state: run.execution }
}

/** Adds what this host observed: a Run recorded elsewhere is never shown as live here. */
export function withRecordedHost(
  facts: ResearchRunStatusFacts,
  recordedOn: string | null | undefined
): ResearchRunStatusFacts {
  const host = recordedOn ?? (facts.liveness === 'foreign' ? facts.recordedOn : null) ?? null
  return host ? { ...facts, recordedOn: host } : facts
}

/**
 * The status the Run's own page shows: the live read, else run.json; with the host that recorded
 * it and the server it was sent to, which run.json can name before the harness's read does.
 */
export function inspectedRunStatusFacts(
  run: Pick<ResearchRunRecord, 'execution' | 'reportedBy'>,
  live: ResearchRunStatusFacts | null | undefined,
  manifest: ResearchRunManifest | null,
  recordedOn: string | null | undefined
): ResearchRunStatusFacts {
  const facts = effectiveRunStatusFacts(
    run,
    live ?? (manifest ? runStatusFactsFromManifest(manifest) : null)
  )
  return withRemoteRun(withRecordedHost(facts, recordedOn), manifest)
}
