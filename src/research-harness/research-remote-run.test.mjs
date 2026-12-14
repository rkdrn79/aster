import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { decideProposal, listProposals } from './research-proposals.mjs'
import { createExperiment } from './research-project.mjs'
import { listRuns } from './research-project-context.mjs'
import { execRemoteRun, placementDigest, remoteRunText } from './research-remote-run.mjs'
import {
  REMOTE_BUNDLE_FILE,
  remoteStageDirectory,
  snapshotForRemoteRun,
  stageRemoteCode
} from './research-remote-run-snapshot.mjs'

const cli = path.join(import.meta.dirname, 'cli.mjs')
const io = { notice: () => {} }

function git(directory, ...args) {
  const result = spawnSync('git', ['-C', directory, ...args], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim()
}

/** A git project with an Experiment and one commit, plus a fake `aster` that answers from files. */
async function withProject(task) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-remote-')))
  const project = path.join(root, 'proj')
  await mkdir(project)
  try {
    git(project, 'init', '-q')
    git(project, 'config', 'user.email', 'a@b.c')
    git(project, 'config', 'user.name', 'a')
    await createExperiment(project, 'lora')
    await writeFile(path.join(project, 'train.py'), 'print("hi")\n')
    git(project, 'add', '-A')
    git(project, 'commit', '-q', '-m', 'first')
    const fake = path.join(root, 'fake-aster.sh')
    await writeFile(
      fake,
      `#!/bin/sh
echo "$3" >> "$FAKE_ASTER_LOG"
cp "$5" "$FAKE_ASTER_CAPTURE.$3.json"
if [ "$3" = launch ]; then ls "$(dirname "$5")" > "$FAKE_ASTER_CAPTURE.stage.txt"; fi
if [ -f "$FAKE_ASTER_FAIL.$3" ]; then echo '{"ok":false,"error":{"code":"x","message":"'"$(cat "$FAKE_ASTER_FAIL.$3")"'"}}'; exit 1; fi
cat "$FAKE_ASTER_REPLY.$3.json"
`
    )
    await chmod(fake, 0o755)
    const env = {
      ORCA_CLI_COMMAND: fake,
      FAKE_ASTER_LOG: path.join(root, 'calls.log'),
      FAKE_ASTER_CAPTURE: path.join(root, 'captured'),
      FAKE_ASTER_REPLY: path.join(root, 'reply'),
      FAKE_ASTER_FAIL: path.join(root, 'fail')
    }
    const before = { ...process.env }
    Object.assign(process.env, env)
    try {
      await task({
        root,
        project,
        reply: (step, body) =>
          writeFile(`${env.FAKE_ASTER_REPLY}.${step}.json`, `${JSON.stringify(body)}\n`),
        fail: (step, message) => writeFile(`${env.FAKE_ASTER_FAIL}.${step}`, message),
        calls: async () =>
          (await readFile(env.FAKE_ASTER_LOG, 'utf8').catch(() => '')).split('\n').filter(Boolean),
        captured: async (step) =>
          JSON.parse(await readFile(`${env.FAKE_ASTER_CAPTURE}.${step}.json`, 'utf8')),
        stagedFiles: async () =>
          (await readFile(`${env.FAKE_ASTER_CAPTURE}.stage.txt`, 'utf8'))
            .split('\n')
            .filter(Boolean)
      })
    } finally {
      for (const key of Object.keys(env)) {
        if (before[key] === undefined) {
          delete process.env[key]
        } else {
          process.env[key] = before[key]
        }
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

function server(name, overrides = {}) {
  return {
    name,
    targetId: name.toLowerCase(),
    home: false,
    chosen: false,
    state: 'ok',
    message: null,
    slurm: false,
    gpusTotal: 8,
    gpusFree: 4,
    pendingJobs: null,
    pendingGpus: null,
    myNextStart: null,
    waitSeconds: 0,
    budget: null,
    line: `${name} 4/8 free`,
    ...overrides
  }
}

function planFixture({ reasons = [], data = [], launcher = 'detached' } = {}) {
  return {
    plan: {
      server: 'Beta',
      targetId: 'beta',
      base: '/scratch/me',
      runDirectory: '/scratch/me/.aster-remote/proj/run-x',
      projectRoot: '/scratch/me/.aster-remote/proj/run-x/repo',
      launcher,
      env: 'conda torch',
      approval: { needed: reasons.length > 0, reasons, limits: { gpus: 1, seconds: 7200 } },
      servers: [
        server('ALPHA', {
          home: true,
          gpusFree: 0,
          pendingJobs: 14,
          waitSeconds: 10800,
          line: 'ALPHA 0/8 free, ~3 h wait'
        }),
        server('Beta', { chosen: true })
      ],
      checks: [{ id: 'environment', ok: true, detail: 'conda torch' }],
      data,
      readAt: new Date().toISOString()
    },
    refusals: []
  }
}

const launchedReply = {
  run: 'lora/x',
  server: 'Beta',
  runDirectory: '/scratch/me/.aster-remote/proj/run-x',
  projectRoot: '/scratch/me/.aster-remote/proj/run-x/repo',
  launcher: 'detached',
  phase: 'shipping',
  watchCommand: 'aster research watch --run lora/x --on exit'
}

const baseOptions = {
  experiment: 'lora',
  name: 'seed 1',
  argv: ['python', 'train.py'],
  on: 'beta',
  gpus: '1',
  time: '1:00:00'
}

async function runIds(project) {
  return (await readdir(path.join(project, '.aster/experiments/lora/runs')).catch(() => [])).filter(
    (name) => !name.startsWith('.')
  )
}

test('a clean tree is bundled by commit and the bundle clones back to that commit', async () => {
  await withProject(async ({ root, project }) => {
    const snapshot = await snapshotForRemoteRun(project, project, { allowDirty: false })
    assert.equal(snapshot.dirty, false)
    assert.equal(snapshot.commit, git(project, 'rev-parse', 'HEAD'))
    assert.equal(snapshot.projectSubdir, '')
    const { stage, bundleBytes } = await stageRemoteCode(project, 'run-1', snapshot)
    assert.ok(bundleBytes > 0)
    git(root, 'clone', '-q', path.join(stage, REMOTE_BUNDLE_FILE), path.join(root, 'clone'))
    assert.equal(git(path.join(root, 'clone'), 'rev-parse', 'HEAD'), snapshot.commit)
    assert.equal(stage, remoteStageDirectory(project, 'run-1'))
  })
})

test('a dirty tree is refused unless --allow-dirty, which stages a patch', async () => {
  await withProject(async ({ project }) => {
    await writeFile(path.join(project, 'train.py'), 'print("changed")\n')
    await assert.rejects(
      snapshotForRemoteRun(project, project, { allowDirty: false }),
      (error) =>
        error.code === 'remote_dirty_tree' &&
        /1 file/u.test(error.message) &&
        /--allow-dirty/u.test(error.message)
    )
    const snapshot = await snapshotForRemoteRun(project, project, { allowDirty: true })
    assert.equal(snapshot.dirty, true)
    assert.ok(snapshot.patch)
    const { stage } = await stageRemoteCode(project, 'run-2', snapshot)
    const patch = await readFile(path.join(stage, 'code.patch'), 'utf8')
    assert.match(patch, /changed/u)
  })
})

test('a project that is not a git repository with a commit is refused plainly', async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-remote-nogit-')))
  try {
    await createExperiment(root, 'lora')
    await assert.rejects(
      snapshotForRemoteRun(root, root, { allowDirty: false }),
      (error) => error.code === 'remote_needs_git' && /git init/u.test(error.message)
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('the record tree does not make a tree dirty, so recording Runs never blocks a launch', async () => {
  await withProject(async ({ project }) => {
    await writeFile(path.join(project, '.aster', 'hosts.json'), '{"servers":{}}\n')
    const snapshot = await snapshotForRemoteRun(project, project, { allowDirty: false })
    assert.equal(snapshot.dirty, false)
  })
})

test('--dry-run prints the plan and the comparison and creates nothing', async () => {
  await withProject(async ({ project, reply, calls }) => {
    await reply('plan', {
      ok: true,
      result: planFixture({
        reasons: ['gpus'],
        data: [{ id: 'imagenet', path: '/data/imagenet', present: true }]
      })
    })
    const result = await execRemoteRun(
      project,
      { ...baseOptions, cwd: project, gpus: '2', data: ['imagenet'], dryRun: true },
      io
    )
    assert.equal(result.remote.status, 'dry-run')
    const text = remoteRunText(result.remote)
    assert.match(text, /dry run, nothing was started/u)
    assert.match(text, /ALPHA 0\/8 free, ~3 h wait · Beta 4\/8 free/u)
    assert.match(text, /Needs the person's decision: 2 GPUs \(limit 1\)/u)
    assert.match(text, /present imagenet/u)
    assert.deepEqual(await calls(), ['plan'])
    assert.deepEqual(await runIds(project), [])
    assert.equal(
      (await readdir(path.join(project, '.aster/local/remote-runs')).catch(() => [])).length,
      0
    )
  })
})

test('a dry run shows what would be refused', async () => {
  await withProject(async ({ project, reply }) => {
    const planned = planFixture()
    planned.refusals = ['imagenet is not at /data/imagenet on Beta.']
    await reply('plan', { ok: true, result: planned })
    const result = await execRemoteRun(project, { ...baseOptions, cwd: project, dryRun: true }, io)
    assert.match(remoteRunText(result.remote), /Would be refused:\n {2}- imagenet is not at/u)
  })
})

test('every refusal from the desktop stops the launch before a Run exists', async () => {
  await withProject(async ({ project, reply, calls }) => {
    const planned = planFixture()
    planned.refusals = ['import torch fails on Beta in conda torch: ModuleNotFoundError.']
    await reply('plan', { ok: true, result: planned })
    await assert.rejects(
      execRemoteRun(project, { ...baseOptions, cwd: project }, io),
      (error) => error.code === 'remote_refused' && /import torch fails/u.test(error.message)
    )
    assert.deepEqual(await calls(), ['plan'])
    assert.deepEqual(await runIds(project), [])
  })
})

test('no connected desktop is a plain refusal with the reason and no Run', async () => {
  await withProject(async ({ project, fail, calls }) => {
    await fail(
      'plan',
      'Running on another server goes through your Aster desktop, and none is attached.'
    )
    await assert.rejects(execRemoteRun(project, { ...baseOptions, cwd: project }, io), (error) =>
      /none is attached/u.test(error.message)
    )
    assert.deepEqual(await runIds(project), [])
    assert.deepEqual(await calls(), ['plan'])
  })
})

test('a missing aster command is refused with where it is needed', async () => {
  await withProject(async ({ project }) => {
    process.env.ORCA_CLI_COMMAND = path.join(project, 'no-such-aster')
    await assert.rejects(
      execRemoteRun(project, { ...baseOptions, cwd: project }, io),
      (error) => error.code === 'remote_no_aster_cli' && /Aster desktop/u.test(error.message)
    )
  })
})

test('a launch at or under 1 GPU and 2 h needs no decision: the Run is made here and handed over', async () => {
  await withProject(async ({ project, reply, calls, captured, stagedFiles }) => {
    await reply('plan', { ok: true, result: planFixture() })
    await reply('launch', { ok: true, result: launchedReply })
    const result = await execRemoteRun(project, { ...baseOptions, cwd: project, id: 'x' }, io)
    assert.equal(result.remote.status, 'launched')
    assert.deepEqual(await calls(), ['plan', 'launch'])
    const manifest = JSON.parse(
      await readFile(path.join(project, '.aster/experiments/lora/runs/x/run.json'), 'utf8')
    )
    assert.equal(manifest.remote.server, 'Beta')
    assert.equal(manifest.remote.phase, 'placing')
    // The Run lists as sent to Beta, so a Run row can say so.
    const listed = await listRuns(project, { experiment: 'lora' })
    assert.deepEqual(
      listed.runs.map((item) => item.remote),
      [{ server: 'Beta', phase: 'placing' }]
    )
    assert.equal(manifest.execution.source, 'aster-remote')
    assert.equal(manifest.code.commit, git(project, 'rev-parse', 'HEAD'))
    assert.deepEqual(manifest.launch.argv, ['python', 'train.py'])
    const sent = await captured('launch')
    assert.equal(sent.runId, 'x')
    assert.equal(sent.commit, manifest.code.commit)
    assert.equal(sent.proposal, null)
    assert.equal(sent.gpus, 1)
    assert.equal(sent.timeLimit, '1:00:00')
    // At the moment of the launch call, the bundle and the request are in the staging folder.
    assert.deepEqual((await stagedFiles()).sort(), ['code.bundle', 'request.json'])
    const text = remoteRunText(result.remote)
    assert.match(text, /is being sent to Beta/u)
    assert.match(text, /aster research watch --run lora\/x --on exit/u)
  })
})

test('over the threshold the person decides first; approval lets the same command through once', async () => {
  await withProject(async ({ project, reply, calls }) => {
    await reply('plan', { ok: true, result: planFixture({ reasons: ['gpus', 'time'] }) })
    await reply('launch', { ok: true, result: launchedReply })
    const options = { ...baseOptions, cwd: project, gpus: '2', time: '4:00:00' }

    const first = await execRemoteRun(project, options, io)
    assert.equal(first.remote.status, 'awaiting-decision')
    assert.equal(first.remote.proposal, 'proposal-1')
    assert.deepEqual(await runIds(project), [])
    const text = remoteRunText(first.remote)
    assert.match(text, /waiting for the person's decision \(proposal-1\)/u)
    assert.match(text, /2 GPUs \(limit 1\) · 4:00:00 \(limit 2 h\)/u)
    assert.match(text, /End your turn/u)

    // Asking again while it is still pending raises no second card.
    const again = await execRemoteRun(project, options, io)
    assert.equal(again.remote.proposal, 'proposal-1')
    assert.equal((await listProposals(project, 'lora')).proposals.length, 1)

    const { proposals } = await listProposals(project, 'lora')
    const [proposal] = proposals
    assert.equal(proposal.placement.schema, 'aster_placement/v1')
    assert.equal(proposal.placement.server, 'Beta')
    assert.deepEqual(proposal.placement.reasons, ['gpus', 'time'])
    assert.equal(proposal.placement.servers.length, 2)
    assert.equal(proposal.placement.servers[0].line, 'ALPHA 0/8 free, ~3 h wait')
    assert.match(
      proposal.command,
      /run exec --on beta --experiment lora --name 'seed 1' --gpus 2 --time 4:00:00/u
    )
    assert.match(proposal.command, / -- python train\.py$/u)
    assert.equal(proposal.state, 'pending')

    await decideProposal(project, {
      id: 'proposal-1',
      decision: 'approved',
      note: null,
      by: 'user'
    })
    const launched = await execRemoteRun(project, { ...options, id: 'y' }, io)
    assert.equal(launched.remote.status, 'launched')
    const after = (await listProposals(project, 'lora')).proposals[0]
    assert.equal(after.state, 'launched')
    assert.equal(after.launchedRun, 'lora/y')

    // The approval was for one launch: the same command asks again.
    const third = await execRemoteRun(project, { ...options, id: 'z' }, io)
    assert.equal(third.remote.status, 'awaiting-decision')
    assert.equal(third.remote.proposal, 'proposal-2')
    assert.deepEqual(
      (await calls()).filter((step) => step === 'launch'),
      ['launch']
    )
  })
})

test('a declined placement is refused with the reason and is not raised again unchanged', async () => {
  await withProject(async ({ project, reply }) => {
    await reply('plan', { ok: true, result: planFixture({ reasons: ['gpus'] }) })
    const options = { ...baseOptions, cwd: project, gpus: '4' }
    await execRemoteRun(project, options, io)
    await decideProposal(project, {
      id: 'proposal-1',
      decision: 'rejected',
      note: 'Beta is for the other team this week',
      by: 'user'
    })
    await assert.rejects(
      execRemoteRun(project, options, io),
      (error) =>
        error.code === 'remote_declined' &&
        /Beta is for the other team this week/u.test(error.message)
    )
    assert.equal((await listProposals(project, 'lora')).proposals.length, 1)
  })
})

test('an approval does not carry over to different code', async () => {
  await withProject(async ({ project, reply }) => {
    await reply('plan', { ok: true, result: planFixture({ reasons: ['gpus'] }) })
    const options = { ...baseOptions, cwd: project, gpus: '4' }
    await execRemoteRun(project, options, io)
    await decideProposal(project, {
      id: 'proposal-1',
      decision: 'approved',
      note: null,
      by: 'user'
    })
    await writeFile(path.join(project, 'train.py'), 'print("v2")\n')
    git(project, 'commit', '-q', '-am', 'second')
    const next = await execRemoteRun(project, options, io)
    assert.equal(next.remote.status, 'awaiting-decision')
    assert.equal(next.remote.proposal, 'proposal-2')
  })
})

test('a launch the desktop never took marks the new Run failed, so a watch on it ends', async () => {
  await withProject(async ({ project, reply, fail }) => {
    await reply('plan', { ok: true, result: planFixture() })
    await fail('launch', 'The desktop did not answer in time.')
    await assert.rejects(
      execRemoteRun(project, { ...baseOptions, cwd: project, id: 'w' }, io),
      (error) =>
        error.code === 'remote_launch_failed' && /did not answer in time/u.test(error.message)
    )
    const manifest = JSON.parse(
      await readFile(path.join(project, '.aster/experiments/lora/runs/w/run.json'), 'utf8')
    )
    assert.equal(manifest.execution.state, 'failed')
    assert.equal(manifest.remote.phase, 'failed-to-start')
    assert.match(manifest.remote.error, /did not answer in time/u)
    assert.equal(
      (await readdir(path.join(project, '.aster/local/remote-runs')).catch(() => [])).length,
      0
    )
  })
})

test('the digest covers the command, the place and the code', async () => {
  const snapshot = { code: { patchSha256: null } }
  const request = {
    server: 'Beta',
    experiment: 'lora',
    argv: ['python', 'train.py'],
    cwd: '',
    gpus: 2,
    timeLimit: '4:00:00',
    data: ['b', 'a'],
    commit: 'abc1234'
  }
  const digest = placementDigest(request, snapshot)
  assert.equal(digest, placementDigest({ ...request, server: 'beta', data: ['a', 'b'] }, snapshot))
  for (const change of [{ gpus: 4 }, { argv: ['python', 'eval.py'] }, { commit: 'def5678' }]) {
    assert.notEqual(digest, placementDigest({ ...request, ...change }, snapshot))
  }
  assert.notEqual(digest, placementDigest(request, { code: { patchSha256: 'f'.repeat(64) } }))
})

function runCli(args, cwd, env = {}) {
  const child = spawn(process.execPath, [cli, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => (stdout += chunk))
  child.stderr.on('data', (chunk) => (stderr += chunk))
  return new Promise((resolve) => child.on('close', (code) => resolve({ code, stdout, stderr })))
}

test('the command line: every run exec rule still applies with --on', async () => {
  await withProject(async ({ project }) => {
    await mkdir(path.join(project, 'sealed'))
    const denied = await runCli(
      [
        'run',
        'exec',
        '--on',
        'beta',
        '--experiment',
        'lora',
        '--gpus',
        '1',
        '--time',
        '1:00:00',
        '--cwd',
        'sealed',
        '--',
        'node',
        'x.js'
      ],
      project
    )
    assert.equal(denied.code, 1)
    assert.match(denied.stderr, /Not started\. Rule sealed-folder-write \(deny\)/u)
    assert.deepEqual(await runIds(project), [])
  })
})

test('the command line: --gpus and --time are required, remote-only flags need --on', async () => {
  await withProject(async ({ project }) => {
    const missing = await runCli(
      ['run', 'exec', '--on', 'beta', '--experiment', 'lora', '--', 'echo', 'hi'],
      project
    )
    assert.equal(missing.code, 1)
    assert.match(missing.stderr, /needs --gpus <n> .* and --time <limit>/u)
    const stray = await runCli(
      ['run', 'exec', '--experiment', 'lora', '--gpus', '1', '--', 'echo', 'hi'],
      project
    )
    assert.equal(stray.code, 1)
    assert.match(stray.stderr, /--gpus go with --on <server>/u)
    const badTime = await runCli(
      [
        'run',
        'exec',
        '--on',
        'beta',
        '--experiment',
        'lora',
        '--gpus',
        '1',
        '--time',
        'soon',
        '--',
        'echo'
      ],
      project
    )
    assert.match(badTime.stderr, /--time is minutes, H:MM:SS or D-HH:MM:SS/u)
  })
})
