import { quotePosixShell } from '../../../shared/shell-argument-quoting'
import {
  researchRunRemoteSchema,
  type ResearchRemoteRunCancelled,
  type ResearchRemoteRunCancelRequest
} from '../../../shared/research/research-remote-run'
import {
  buildSlurmCancelCommand,
  parseSlurmCancelOutput
} from '../../../shared/research/research-slurm-actions'
import { ResearchRemoteRefusal, type ResearchRemoteRunDeps } from './research-remote-run-deps'
import { homeRecordRoot, homeRunFiles, recordOf } from './research-remote-run-home'

const ENDED = new Set(['succeeded', 'failed', 'cancelled'])

/** The home Run's `remote` block and whether it has ended, read from its run.json. */
export async function readHomeRemoteRun(
  deps: Pick<ResearchRemoteRunDeps, 'home'>,
  request: ResearchRemoteRunCancelRequest
) {
  const root = await homeRecordRoot(deps.home.ops, request.project)
  const files = homeRunFiles({ ...request, root })
  const text = await deps.home.ops.readText(files.manifest, 1024 * 1024)
  if (text === null) {
    throw new ResearchRemoteRefusal(`There is no Run ${request.experiment}/${request.runId}.`)
  }
  const manifest = recordOf(JSON.parse(text))
  const remote = researchRunRemoteSchema.safeParse(manifest.remote)
  if (!remote.success) {
    throw new ResearchRemoteRefusal(
      `${request.experiment}/${request.runId} did not run on another server; cancel it with run cancel where it runs.`
    )
  }
  return { remote: remote.data, ended: ENDED.has(String(recordOf(manifest.execution).state)) }
}

/**
 * `run cancel` for a Run the desktop carried over SSH: `scancel` for a SLURM job, else TERM to
 * the harness, which records the Run as cancelled. The pid is checked to still be that Run's.
 */
export async function cancelRemoteRun(
  deps: ResearchRemoteRunDeps,
  request: ResearchRemoteRunCancelRequest
): Promise<ResearchRemoteRunCancelled> {
  const { remote, ended } = await readHomeRemoteRun(deps, request)
  const answer = (
    state: ResearchRemoteRunCancelled['state'],
    how: ResearchRemoteRunCancelled['how']
  ): ResearchRemoteRunCancelled => ({
    run: `${request.experiment}/${request.runId}`,
    server: remote.server,
    route: 'desktop',
    state,
    how
  })
  if (ended || remote.phase === 'ended' || remote.phase === 'failed-to-start') {
    return answer('already-ended', null)
  }
  if (remote.route === 'relay') {
    throw new ResearchRemoteRefusal(
      `${request.experiment}/${request.runId} went through a mirror; its home server cancels it.`
    )
  }
  const target =
    (remote.targetId ? deps.listTargets().find((item) => item.id === remote.targetId) : null) ??
    deps.findTarget(remote.server)
  if (!target) {
    throw new ResearchRemoteRefusal(`Aster has no SSH server named "${remote.server}" any more.`)
  }
  const ops = deps.opsFor(target.id, target.label)
  if (remote.launcher === 'slurm' && remote.jobId) {
    const result = await ops.exec(buildSlurmCancelCommand(remote.jobId), 30_000)
    const parsed = parseSlurmCancelOutput(result.ok ? result.stdout : (result.output ?? ''))
    if (!result.ok || !parsed.ok) {
      throw new Error(
        `scancel on ${target.label} did not take job ${remote.jobId}: ${result.ok ? parsed.message : result.message}`
      )
    }
    return answer('cancelling', 'scancel')
  }
  if (typeof remote.pid !== 'number') {
    return answer('not-found', null)
  }
  // Why the args check: a pid the Run no longer holds may be someone else's process by now.
  const probe = await ops.exec(
    `ps -o args= -p ${Math.trunc(remote.pid)} 2>/dev/null || true`,
    15_000
  )
  const args = probe.ok ? probe.stdout : ''
  if (!args.includes('run exec') || !args.includes(request.runId)) {
    return answer('already-ended', null)
  }
  const killed = await ops.exec(
    `kill -TERM ${quotePosixShell(String(Math.trunc(remote.pid)))}`,
    15_000
  )
  return killed.ok ? answer('cancelling', 'signal') : answer('already-ended', null)
}
