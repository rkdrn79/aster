import { createHash, randomBytes } from 'node:crypto'
import { mkdir, realpath, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { agentIdentityFromEnvironment } from './research-agent-identity.mjs'
import { CODE_PATCH_FILE } from './research-code-capture.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { addProposal, listProposals, markProposalLaunched } from './research-proposals.mjs'
import { createRun } from './research-project.mjs'
import { researchPreflight } from './research-preflight.mjs'
import { assertExperimentExists, shellQuotedCommand } from './research-run-exec.mjs'
import { updateRunManifest } from './research-run-manifest.mjs'
import { callAster } from './research-remote-run-call.mjs'
import {
  awaitingRegistrationText,
  declinedMirrorError,
  mirrorOfferLine,
  raiseMirrorRegistration,
  routeText,
  spendMirrorCard
} from './research-remote-run-mirror.mjs'
import {
  REMOTE_REQUEST_FILE,
  removeRemoteStage,
  remoteStageDirectory,
  snapshotForRemoteRun,
  stageRemoteCode
} from './research-remote-run-snapshot.mjs'

/**
 * `run exec --on <server>`: the same command, sent to another server. Everything the home host
 * can check, it checks itself (rules, the Experiment, the code, a clean tree); the person's relay
 * (a registered mirror) or else the Aster desktop answers where it could go and carries it there.
 * The Run record is made here, in the home project, and whoever carries it fills it in as it goes.
 */
export const REMOTE_RUN_REMOTE_SOURCE = 'aster-remote'
const PLACEMENT_SCHEMA = 'aster_placement/v1'
const TIME_LIMIT = /^(?:\d+-\d{1,2}(?::\d{1,2}){0,2}|\d+(?::\d{1,2}){0,2})$/u

function integer(value, label) {
  if (typeof value !== 'string' || !/^\d+$/u.test(value)) {
    throw new HarnessError('usage', `${label} takes a whole number`)
  }
  return Number(value)
}

/** The option values a remote launch needs, checked. */
function remoteOptions(options) {
  if (!options.gpus || !options.time) {
    throw new HarnessError(
      'usage',
      'A Run sent to another server needs --gpus <n> (0 for CPU only) and --time <limit> (e.g. 4:00:00), so the placement can be judged'
    )
  }
  const gpus = integer(options.gpus, '--gpus')
  if (gpus > 64) {
    throw new HarnessError('usage', '--gpus must be at most 64')
  }
  if (!TIME_LIMIT.test(options.time)) {
    throw new HarnessError(
      'usage',
      '--time is minutes, H:MM:SS or D-HH:MM:SS, for example 90, 4:00:00 or 1-12:00:00'
    )
  }
  return {
    gpus,
    time: options.time,
    cpus: options.cpus === undefined ? undefined : integer(options.cpus, '--cpus'),
    partition: options.partition,
    memory: options.mem,
    data: [...new Set(options.data ?? [])]
  }
}

/** Options the target's own `run exec` takes, in the form it reads them. */
function executionArguments(options) {
  const args = []
  const add = (flag, value) => {
    if (value !== undefined && value !== null && value !== '') {
      args.push(flag, String(value))
    }
  }
  add('--config', options.config)
  for (const definition of options.metricDefinitions ?? []) {
    add('--metric-def', definition)
  }
  add('--dataset-id', options.datasetId)
  add('--dataset-revision', options.datasetRevision)
  add('--split', options.split)
  add('--evaluator-revision', options.evaluatorRevision)
  return args
}

function newRunId() {
  return `run-${new Date().toISOString().replace(/[-:.]/gu, '').toLowerCase()}-${randomBytes(4).toString('hex')}`
}

/** Identifies this exact placement, so an approval holds for the same code, command and place. */
export function placementDigest(request, snapshot) {
  const canonical = JSON.stringify({
    server: request.server.toLowerCase(),
    experiment: request.experiment,
    argv: request.argv,
    cwd: request.cwd,
    gpus: request.gpus,
    timeLimit: request.timeLimit,
    data: [...request.data].sort(),
    commit: request.commit,
    patch: snapshot.code.patchSha256 ?? null
  })
  return createHash('sha256').update(canonical).digest('hex').slice(0, 32)
}

async function writeRequestFile(project, runId, payload) {
  const stage = remoteStageDirectory(project, runId)
  await mkdir(stage, { recursive: true })
  const file = path.join(stage, REMOTE_REQUEST_FILE)
  await writeFile(file, `${JSON.stringify(payload)}\n`)
  return file
}

function reasonText(plan, request) {
  const parts = []
  if (plan.approval.reasons.includes('gpus')) {
    parts.push(`${request.gpus} GPUs (limit ${plan.approval.limits.gpus})`)
  }
  if (plan.approval.reasons.includes('time')) {
    parts.push(`${request.timeLimit} (limit ${plan.approval.limits.seconds / 3600} h)`)
  }
  return parts.join(' · ')
}

function comparisonText(plan) {
  return plan.servers.map((server) => server.line).join(' · ')
}

function placementPayload(request, snapshot, plan, digest) {
  return {
    schema: PLACEMENT_SCHEMA,
    digest,
    server: plan.server,
    home: plan.servers.find((server) => server.home)?.name ?? null,
    gpus: request.gpus,
    timeLimit: request.timeLimit,
    reasons: plan.approval.reasons,
    commit: request.commit,
    dirty: snapshot.dirty,
    runDirectory: plan.runDirectory,
    servers: plan.servers.map((server) => ({
      name: server.name,
      home: server.home,
      chosen: server.chosen,
      state: server.state,
      gpusTotal: server.gpusTotal,
      gpusFree: server.gpusFree,
      pendingJobs: server.pendingJobs,
      waitSeconds: server.waitSeconds,
      line: server.line
    })),
    data: plan.data.map((item) => ({ id: item.id, present: item.present }))
  }
}

/** The command a person's approval lets the agent run again: the one it ran, flags and all. */
function rerunCommand(options, request) {
  const flags = [
    `--on ${shellQuotedCommand([request.server])}`,
    `--experiment ${shellQuotedCommand([request.experiment])}`,
    `--name ${shellQuotedCommand([request.name])}`,
    `--gpus ${request.gpus}`,
    `--time ${request.timeLimit}`,
    ...(request.partition ? [`--partition ${shellQuotedCommand([request.partition])}`] : []),
    ...(request.cpus ? [`--cpus ${request.cpus}`] : []),
    ...(request.memory ? [`--mem ${shellQuotedCommand([request.memory])}`] : []),
    ...request.data.map((id) => `--data ${shellQuotedCommand([id])}`),
    ...(options.allowDirty ? ['--allow-dirty'] : []),
    ...(options.cwd ? [`--cwd ${shellQuotedCommand([options.cwd])}`] : []),
    ...(options.config ? [`--config ${shellQuotedCommand([options.config])}`] : []),
    ...(options.metricDefinitions ?? []).map((item) => `--metric-def ${shellQuotedCommand([item])}`)
  ]
  const cli = process.argv[1] ? shellQuotedCommand([process.argv[1]]) : 'cli.mjs'
  return `node ${cli} run exec ${flags.join(' ')} -- ${shellQuotedCommand(request.argv)}`
}

/**
 * Where an approval for this exact placement stands: the newest proposal carrying its digest.
 * `launched` ones are spent; an approval is for one launch.
 */
async function placementDecision(project, experiment, digest) {
  const { proposals } = await listProposals(project, experiment, { state: 'all' })
  const mine = proposals.filter(
    (proposal) => proposal.placement?.digest === digest && proposal.state !== 'launched'
  )
  return mine.at(-1) ?? null
}

async function raisePlacement(project, options, request, snapshot, plan, digest) {
  const reasons = reasonText(plan, request)
  const { proposal } = await addProposal(project, {
    experiment: request.experiment,
    title: `Run on ${plan.server}: ${request.name}`.slice(0, 200),
    rationale: [
      `Send "${request.name}" to ${plan.server} (${request.gpus} GPU${request.gpus === 1 ? '' : 's'}, up to ${request.timeLimit}).`,
      `It needs your decision because it asks for ${reasons}.`,
      `Compared: ${comparisonText(plan)}.`
    ].join(' '),
    command: rerunCommand(options, request),
    cwd: options.cwd,
    placement: placementPayload(request, snapshot, plan, digest)
  })
  return proposal
}

/** Marks a Run the desktop never took as failed, so a watch on it ends instead of waiting. */
async function failUntakenRun(created, message) {
  const now = new Date().toISOString()
  await updateRunManifest(created.paths, (manifest) => {
    if (manifest.remote?.phase !== 'placing') {
      // The desktop already has it; its own record of the Run says what happened.
      return manifest
    }
    return {
      ...manifest,
      execution: {
        state: 'failed',
        reportedBy: 'manifest',
        observedAt: now,
        exitCode: null,
        source: REMOTE_RUN_REMOTE_SOURCE,
        evidence: 'launch-failed'
      },
      launch: { ...manifest.launch, finishedAt: now },
      remote: { ...manifest.remote, phase: 'failed-to-start', error: message.slice(0, 1000) }
    }
  }).catch(() => undefined)
}

/**
 * `--dry-run`, a placement waiting on a decision, a refusal, or a launch. Returns
 * `{ remote: { status, ... } }`; a refusal throws with the reason.
 */
export async function execRemoteRun(projectPath, options, io) {
  const argv = options.argv ?? []
  if (argv.length === 0) {
    throw new HarnessError('usage', 'run exec needs a command after --')
  }
  const remote = remoteOptions(options)
  const project = await realpath(projectPath)
  const cwd = await realpath(path.resolve(options.cwd ?? process.cwd()))
  await assertExperimentExists(project, options.experiment)
  if (options.preflight) {
    const readiness = await researchPreflight(project, options.experiment, {
      loop: options.preflight === 'loop'
    })
    if (!readiness.ready) {
      throw new HarnessError(
        'preflight_blocked',
        `Run was not created; resolve: ${readiness.blockers.map((item) => item.id).join(', ')}`
      )
    }
  }
  const snapshot = await snapshotForRemoteRun(project, cwd, { allowDirty: options.allowDirty })
  const runId = options.id ?? newRunId()
  const request = {
    server: options.on,
    project,
    experiment: options.experiment,
    name: options.name ?? shellQuotedCommand(argv).slice(0, 120),
    runId,
    argv,
    cwd: snapshot.cwd,
    gpus: remote.gpus,
    timeLimit: remote.time,
    ...(remote.partition ? { partition: remote.partition } : {}),
    ...(remote.cpus ? { cpus: remote.cpus } : {}),
    ...(remote.memory ? { memory: remote.memory } : {}),
    data: remote.data,
    commit: snapshot.commit,
    dirty: snapshot.dirty,
    repoRoot: snapshot.repoRoot,
    projectSubdir: snapshot.projectSubdir,
    execArgs: executionArguments(options)
  }

  const requestFile = await writeRequestFile(project, runId, request)
  let planned
  try {
    planned = await callAster('plan', requestFile)
  } catch (error) {
    await removeRemoteStage(project, runId)
    throw error
  }
  const { plan, refusals, route = 'desktop', registration = null } = planned
  const summary = { server: options.on, runId, commit: snapshot.commit, dirty: snapshot.dirty }
  if (options.dryRun) {
    await removeRemoteStage(project, runId)
    return {
      remote: { status: 'dry-run', ...summary, request, plan, refusals, route, registration }
    }
  }
  const rerun = rerunCommand(options, request)
  const mirrorCard = { experiment: options.experiment, command: rerun, cwd: options.cwd }
  if ((!plan || refusals.length > 0) && registration?.need === 'no-desktop') {
    await removeRemoteStage(project, runId)
    const { proposal, declined } = await raiseMirrorRegistration(project, mirrorCard, registration)
    if (declined) {
      throw declinedMirrorError(registration, proposal)
    }
    return {
      remote: { status: 'awaiting-registration', ...summary, proposal: proposal.id, registration }
    }
  }
  if (!plan || refusals.length > 0) {
    await removeRemoteStage(project, runId)
    throw new HarnessError(
      'remote_refused',
      `Not started. ${refusals.join('\n')}\nSee the plan without launching: add --dry-run.`
    )
  }

  // Over the threshold the person decides first, on a card in the chat.
  const digest = placementDigest(request, snapshot)
  let approved = null
  if (plan.approval.needed) {
    const decision = await placementDecision(project, options.experiment, digest)
    if (decision?.state === 'rejected') {
      await removeRemoteStage(project, runId)
      throw new HarnessError(
        'remote_declined',
        `Not started. The person declined running this on ${plan.server}${decision.decision?.note ? `: ${decision.decision.note}` : ''}. Do not send it again unchanged; ask what they want instead.`
      )
    }
    if (decision?.state === 'approved') {
      approved = decision
    } else {
      const proposal =
        decision ?? (await raisePlacement(project, options, request, snapshot, plan, digest))
      await removeRemoteStage(project, runId)
      return {
        remote: {
          status: 'awaiting-decision',
          ...summary,
          proposal: proposal.id,
          reasons: plan.approval.reasons,
          comparison: comparisonText(plan),
          reasonText: reasonText(plan, request),
          plan
        }
      }
    }
  }

  const staged = await stageRemoteCode(project, runId, snapshot)
  const startedAt = new Date().toISOString()
  const command = shellQuotedCommand(argv)
  const created = await createRun(
    project,
    { ...options, id: runId, name: request.name, command },
    {
      execution: {
        state: 'running',
        reportedBy: 'manifest',
        observedAt: startedAt,
        exitCode: null,
        source: REMOTE_RUN_REMOTE_SOURCE
      },
      code: snapshot.code,
      launch: {
        startedAt,
        finishedAt: null,
        durationMs: null,
        host: os.hostname(),
        platform: process.platform,
        pid: null,
        harnessPid: null,
        signal: null,
        argv,
        cwd,
        by: REMOTE_RUN_REMOTE_SOURCE
      },
      job: null,
      agent: agentIdentityFromEnvironment(),
      files: snapshot.patch ? { [CODE_PATCH_FILE]: snapshot.patch } : {}
    }
  )
  await updateRunManifest(created.paths, (manifest) => ({
    ...manifest,
    remote: {
      server: plan.server,
      phase: 'placing',
      commit: snapshot.commit,
      dirty: snapshot.dirty
    }
  }))
  const launchFile = await writeRequestFile(project, runId, {
    ...request,
    stageDirectory: staged.stage,
    proposal: approved?.id ?? null
  })
  let launched
  try {
    launched = await callAster('launch', launchFile)
  } catch (error) {
    await failUntakenRun(created, error.message)
    await removeRemoteStage(project, runId)
    throw new HarnessError(
      'remote_launch_failed',
      `The Run ${created.ref} was created but could not be sent: ${error.message}`
    )
  }
  if (approved) {
    await markProposalLaunched(project, { id: approved.id, run: created.ref }).catch((error) =>
      io.notice(`could not record the launch of ${approved.id}: ${error.message}`)
    )
  }
  // Why after the launch: a card for a Run that never went would only be noise.
  let mirrorProposal = null
  if (registration?.need === 'optional') {
    const card = await raiseMirrorRegistration(project, mirrorCard, registration).catch((error) => {
      io.notice(`could not ask for a mirror on ${registration.server}: ${error.message}`)
      return null
    })
    mirrorProposal = card && !card.declined ? card.proposal.id : null
  } else if (!registration && (launched.route ?? route) === 'relay') {
    await spendMirrorCard(project, mirrorCard, created.ref, io.notice)
  }
  return {
    remote: {
      status: 'launched',
      ...summary,
      ref: created.ref,
      launched,
      route: launched.route ?? route,
      mirrorProposal,
      comparison: comparisonText(plan),
      paths: created.paths
    }
  }
}

function checkLine(check) {
  return `  ${check.ok ? 'ok     ' : 'FAILED '} ${check.id}: ${check.detail}`
}

/** What a person or agent reads for each kind of answer. */
export function remoteRunText(remote) {
  const lines = []
  if (remote.status === 'dry-run') {
    const { plan } = remote
    lines.push(`Placement plan for ${remote.request.name} (dry run, nothing was started or copied)`)
    if (plan) {
      lines.push(
        `Target: ${plan.server}, ${plan.launcher === 'slurm' ? 'SLURM' : 'a detached process'}, in ${plan.runDirectory}`,
        `Route: ${routeText(remote.route)}`,
        `Compare: ${comparisonText(plan)}`,
        plan.approval.needed
          ? `Needs the person's decision: ${reasonText(plan, remote.request)}`
          : 'Needs no decision (1 GPU or fewer, 2 h or less)',
        `Code: commit ${remote.commit.slice(0, 10)}${remote.dirty ? ' plus your uncommitted changes as a patch' : ', a clean tree'}`,
        ...(plan.env ? [`Environment: ${plan.env}`] : []),
        ...(plan.data.length
          ? [
              'Data:',
              ...plan.data.map(
                (item) => `  ${item.present ? 'present' : 'MISSING'} ${item.id}: ${item.path}`
              )
            ]
          : []),
        'Checks on the server:',
        ...plan.checks.map(checkLine)
      )
    }
    if (remote.registration) {
      lines.push(mirrorOfferLine(remote.registration))
    }
    lines.push(
      remote.refusals.length
        ? `Would be refused:\n${remote.refusals.map((line) => `  - ${line}`).join('\n')}`
        : 'It would be sent.'
    )
    return lines.join('\n')
  }
  if (remote.status === 'awaiting-decision') {
    return [
      `Not started: waiting for the person's decision (${remote.proposal}).`,
      `Running this on ${remote.plan.server} needs it: ${remote.reasonText}.`,
      `Compared: ${remote.comparison}`,
      'Aster shows it as a card in the chat. End your turn now; Aster tells you when it is decided. If approved, run this same command again.'
    ].join('\n')
  }
  if (remote.status === 'awaiting-registration') {
    return awaitingRegistrationText(remote)
  }
  return [
    `[aster] ${remote.ref} is being sent to ${remote.launched.server} ${routeText(remote.route)} (${remote.launched.launcher === 'slurm' ? 'SLURM' : 'detached'}); code ${remote.commit.slice(0, 10)}${remote.dirty ? ' + patch' : ''}.`,
    `Compared: ${remote.comparison}`,
    `The Run stays here: its state, metrics, log and digest are copied back while it runs, and its big files stay on ${remote.launched.server} as path@${remote.launched.server}.`,
    ...(remote.mirrorProposal
      ? [
          `Aster also asked the person to register a mirror on ${remote.launched.server}, so later Runs go with their computer off.`
        ]
      : []),
    `To be woken when it ends: ${remote.launched.watchCommand}`,
    'Create that watch, then end your turn. Do not poll.'
  ].join('\n')
}

export function remoteRunExitCode(remote) {
  return remote.status === 'dry-run' && remote.refusals.length > 0 ? 1 : 0
}
