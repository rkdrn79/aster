import { spawnSync } from 'node:child_process'
import { mkdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { CODE_PATCH_FILE, captureLaunchCode } from './research-code-capture.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { remoteRunPaths } from './research-layout.mjs'

/** The history carried to another server is capped; the desktop refuses a bigger bundle too. */
export const REMOTE_BUNDLE_MAX_BYTES = 128 * 1024 * 1024
export const REMOTE_BUNDLE_FILE = 'code.bundle'
export const REMOTE_REQUEST_FILE = 'request.json'
const MAX_GIT_OUTPUT_BYTES = 16 * 1024 * 1024
// Why the runtime's own folder: Windows would resolve a bare `git` in the cwd first.
const SPAWN_CWD = path.dirname(process.execPath)

function git(directory, args) {
  const result = spawnSync('git', ['-C', directory, ...args], {
    cwd: SPAWN_CWD,
    encoding: 'utf8',
    maxBuffer: MAX_GIT_OUTPUT_BYTES,
    windowsHide: true,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }
  })
  return result.status === 0 && !result.error
    ? { ok: true, text: result.stdout.trim() }
    : { ok: false, text: (result.stderr ?? result.error?.message ?? '').trim() }
}

function posix(value) {
  return value.split(path.sep).join('/')
}

/**
 * What a Run sent to another server carries: the commit it runs at, whether the tree was clean,
 * and where in the repository the project and the command sit. A dirty tree is refused unless the
 * caller asked for its patch to go along; no repository, no commit, or a command inside some other
 * repository is refused with the sentence to fix it.
 */
export async function snapshotForRemoteRun(project, cwd, { allowDirty }) {
  const startedAt = new Date().toISOString()
  const captured = await captureLaunchCode(cwd, project, startedAt)
  const { code } = captured
  const root = git(project, ['rev-parse', '--show-toplevel'])
  if (!root.ok || !code.commit) {
    throw new HarnessError(
      'remote_needs_git',
      'A Run sent to another server is carried as a git commit. This project is not a git repository with at least one commit: run `git init` and commit, then try again.'
    )
  }
  if (code.nested?.length) {
    throw new HarnessError(
      'remote_nested_repository',
      `The working directory is inside another repository (${code.nested[0].path}). Run it from the project's own repository.`
    )
  }
  const repoRoot = await realpath(root.text)
  const relativeCwd = path.relative(repoRoot, cwd)
  const relativeProject = path.relative(repoRoot, project)
  for (const relative of [relativeCwd, relativeProject]) {
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new HarnessError(
        'remote_outside_repository',
        'The project and the working directory must both be inside the git repository the code is carried from.'
      )
    }
  }
  if (code.dirty && !allowDirty) {
    const changed = git(repoRoot, ['status', '--porcelain=v1', '--untracked-files=normal'])
    const count = changed.ok ? changed.text.split('\n').filter(Boolean).length : null
    throw new HarnessError(
      'remote_dirty_tree',
      `The working tree has uncommitted changes${count ? ` (${count} file${count === 1 ? '' : 's'})` : ''}, and the other server runs a commit. Commit them first, or pass --allow-dirty to ship them along as a patch.`
    )
  }
  return {
    commit: code.commit,
    dirty: code.dirty === true,
    code,
    patch: captured.patch,
    repoRoot,
    projectSubdir: posix(relativeProject),
    cwd: posix(relativeCwd)
  }
}

/** The folder code waits in on this host until the desktop has carried it over. */
export function remoteStageDirectory(project, runId) {
  return path.join(remoteRunPaths(project).staging, runId)
}

/** Writes `code.bundle` (and `code.patch` for a dirty tree) into the staging folder. */
export async function stageRemoteCode(project, runId, snapshot) {
  const stage = remoteStageDirectory(project, runId)
  await rm(stage, { recursive: true, force: true })
  await mkdir(stage, { recursive: true })
  const bundle = path.join(stage, REMOTE_BUNDLE_FILE)
  const made = git(snapshot.repoRoot, ['bundle', 'create', bundle, 'HEAD'])
  if (!made.ok) {
    throw new HarnessError('remote_bundle_failed', `git could not bundle the code: ${made.text}`)
  }
  const { size } = await stat(bundle)
  if (size > REMOTE_BUNDLE_MAX_BYTES) {
    await rm(stage, { recursive: true, force: true })
    throw new HarnessError(
      'remote_bundle_too_large',
      `The repository's history is ${Math.round(size / 1024 / 1024)} MiB, more than the ${Math.round(REMOTE_BUNDLE_MAX_BYTES / 1024 / 1024)} MiB Aster carries between servers. Ask the person to put the code on the other server some other way.`
    )
  }
  if (snapshot.dirty && snapshot.patch) {
    await writeFile(path.join(stage, CODE_PATCH_FILE), snapshot.patch)
  }
  return { stage, bundleBytes: size }
}

export async function removeRemoteStage(project, runId) {
  await rm(remoteStageDirectory(project, runId), { recursive: true, force: true })
}
