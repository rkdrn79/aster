import { parentPort, workerData } from 'node:worker_threads'
import { ClaudeHookService } from '../claude/hook-service'
import { deliverAsterSkillsToClaudeConfigDir } from '../skills/aster-skill-delivery-local'
import { provisionClaudeAccountProfile } from './claude-profile-setup'
import type { ClaudeProfileSetupJob } from './claude-profile-setup-worker'

if (!parentPort) {
  throw new Error('Claude account setup must run on a worker thread')
}
const port = parentPort
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: runClaudeProfileSetupInWorker is the only spawner and passes a ClaudeProfileSetupJob.
const job = workerData as ClaudeProfileSetupJob

void provisionClaudeAccountProfile({
  dataRoot: job.dataRoot,
  profile: job.profile,
  userHome: job.userHome,
  userConfigDir: job.userConfigDir,
  installHooks: job.hooks
    ? ({ configDir }) =>
        new ClaudeHookService().install({ configDir, claudeVersion: job.claudeVersion })
    : null,
  installSkills: async ({ configDir }) => {
    const reports = await deliverAsterSkillsToClaudeConfigDir(configDir, {
      optionalAsterSkills: job.optionalAsterSkills
    })
    if (reports.some((report) => report.outcome === 'failed')) {
      throw new Error(reports.map((report) => report.detail).join('; '))
    }
    // Why linked: an empty report means the profile shares ~/.claude/skills, filled at startup.
    return reports.length === 0
      ? 'linked'
      : reports.some((report) => report.outcome === 'installed')
        ? 'synced'
        : 'unchanged'
  }
})
  .then(
    (report) => port.postMessage({ ok: true, report }),
    (error: unknown) => port.postMessage({ ok: false, error: String(error) })
  )
  .finally(() => port.close())
