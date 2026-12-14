import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { addProposal, decideProposal, listProposals } from './research-proposals.mjs'
import { createExperiment } from './research-project.mjs'
import { execRemoteRun, remoteRunExitCode, remoteRunText } from './research-remote-run.mjs'

const io = { notice: () => {} }

function git(directory, ...args) {
  const result = spawnSync('git', ['-C', directory, ...args], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
}

/** A git project with an Experiment and a fake `aster` that answers each step from a file. */
async function withProject(task) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-mirror-')))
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
cat "$FAKE_ASTER_REPLY.$3.json"
`
    )
    await chmod(fake, 0o755)
    const env = {
      ORCA_CLI_COMMAND: fake,
      FAKE_ASTER_LOG: path.join(root, 'calls.log'),
      FAKE_ASTER_REPLY: path.join(root, 'reply')
    }
    const before = { ...process.env }
    Object.assign(process.env, env)
    try {
      await task({
        project,
        reply: (step, result) =>
          writeFile(
            `${env.FAKE_ASTER_REPLY}.${step}.json`,
            `${JSON.stringify({ ok: true, result })}\n`
          ),
        calls: async () =>
          (await readFile(env.FAKE_ASTER_LOG, 'utf8').catch(() => '')).split('\n').filter(Boolean)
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

const options = (project, extra = {}) => ({
  experiment: 'lora',
  name: 'seed 1',
  argv: ['python', 'train.py'],
  on: 'beta',
  gpus: '1',
  time: '1:00:00',
  cwd: project,
  ...extra
})

const registrationOf = (project, need) => ({
  schema: 'aster_mirror_request/v1',
  digest: 'a1b2c3d4e5f60718',
  server: 'Beta',
  home: 'ALPHA',
  project: { name: 'proj', homePath: project },
  base: '/scratch/me',
  datasets: { imagenet: '/data/imagenet' },
  env: {},
  need
})

function plan(overrides = {}) {
  return {
    server: 'Beta',
    targetId: 'beta',
    base: '/scratch/me',
    runDirectory: '/scratch/me/.aster-remote/proj/run-x',
    projectRoot: '/scratch/me/.aster-remote/proj/run-x/repo',
    launcher: 'slurm',
    env: null,
    approval: { needed: false, reasons: [], limits: { gpus: 1, seconds: 7200 } },
    servers: [
      { name: 'ALPHA', home: true, chosen: false, line: 'ALPHA 0/8 free' },
      { name: 'Beta', home: false, chosen: true, line: 'Beta 4/8 free' }
    ],
    checks: [],
    data: [],
    readAt: new Date().toISOString(),
    ...overrides
  }
}

const launched = (route) => ({
  run: 'lora/x',
  server: 'Beta',
  runDirectory: '/scratch/me/.aster-remote/proj/run-x',
  projectRoot: '/scratch/me/.aster-remote/proj/run-x/repo',
  launcher: 'slurm',
  phase: 'shipping',
  ...(route ? { route } : {}),
  watchCommand: 'aster research watch --run lora/x --on exit'
})

const noDesktop = (project) => ({
  plan: null,
  refusals: ['Running on another server goes through your Aster desktop, and none is attached.'],
  registration: registrationOf(project, 'no-desktop')
})

const mirrorCards = async (project) =>
  (await listProposals(project, 'lora')).proposals.filter((item) => item.mirror)

test('no desktop and no mirror: one card asks the person, the Run waits, nothing is created', async () => {
  await withProject(async ({ project, reply, calls }) => {
    await reply('plan', noDesktop(project))
    const result = await execRemoteRun(project, options(project, { allowDirty: false }), io)
    const { remote } = result
    assert.equal(remote.status, 'awaiting-registration')
    assert.equal(remote.proposal, 'proposal-1')
    assert.equal(remote.server, 'beta')
    assert.equal(remote.registration.server, 'Beta')
    assert.equal(remoteRunExitCode(remote), 0)
    assert.equal(
      remoteRunText(remote),
      [
        'Not started: Beta has no registered mirror for this project, and no Aster desktop is attached to carry the Run.',
        'Aster shows a card asking the person to register one, once; after that Runs to Beta go through their own relay, also while their computer is off.',
        'End your turn now; Aster tells you when it is decided. If approved, run this same command again.'
      ].join('\n')
    )
    assert.deepEqual(await calls(), ['plan'])
    const runs = await readdir(path.join(project, '.aster/experiments/lora/runs')).catch(() => [])
    assert.deepEqual(
      runs.filter((name) => !name.startsWith('.')),
      []
    )
    assert.equal(
      (await readdir(path.join(project, '.aster/local/remote-runs')).catch(() => [])).length,
      0
    )

    const [card] = await mirrorCards(project)
    assert.equal(card.title, 'Register a mirror on Beta for proj')
    assert.equal(card.state, 'pending')
    assert.equal(card.mirror.digest, 'a1b2c3d4e5f60718')
    assert.equal(card.mirror.need, 'no-desktop')
    assert.match(
      card.rationale,
      /No Aster desktop is attached to carry Runs of proj to Beta now\./u
    )
    assert.match(
      card.rationale,
      /through your own relay instead, also while your computer is off\./u
    )
    assert.match(
      card.rationale,
      /Beta accepts only Runs of proj, and only inside the folder you approve\./u
    )
    assert.match(
      card.command,
      /run exec --on beta --experiment lora --name 'seed 1' --gpus 1 --time 1:00:00/u
    )
    assert.match(card.command, / -- python train\.py$/u)
  })
})

test('asking again raises no second card while one is pending or approved', async () => {
  await withProject(async ({ project, reply }) => {
    await reply('plan', noDesktop(project))
    await execRemoteRun(project, options(project), io)
    const pending = await execRemoteRun(project, options(project), io)
    assert.equal(pending.remote.proposal, 'proposal-1')
    await decideProposal(project, {
      id: 'proposal-1',
      decision: 'approved',
      note: null,
      by: 'user'
    })
    const approved = await execRemoteRun(project, options(project), io)
    assert.equal(approved.remote.proposal, 'proposal-1')
    assert.equal((await mirrorCards(project)).length, 1)
  })
})

test('a declined registration is not asked again, and says why', async () => {
  await withProject(async ({ project, reply }) => {
    await reply('plan', noDesktop(project))
    await execRemoteRun(project, options(project), io)
    await decideProposal(project, {
      id: 'proposal-1',
      decision: 'rejected',
      note: 'I do not want a copy on Beta',
      by: 'user'
    })
    await assert.rejects(
      execRemoteRun(project, options(project), io),
      (error) =>
        error.code === 'remote_declined' &&
        /declined registering a mirror on Beta: I do not want a copy on Beta/u.test(error.message)
    )
    assert.equal((await mirrorCards(project)).length, 1)
  })
})

test('a refusal without a registration is still a refusal', async () => {
  await withProject(async ({ project, reply }) => {
    await reply('plan', { plan: null, refusals: ['No server named beta.'] })
    await assert.rejects(
      execRemoteRun(project, options(project), io),
      (error) => error.code === 'remote_refused' && /No server named beta/u.test(error.message)
    )
    assert.equal((await mirrorCards(project)).length, 0)
  })
})

test('a launch through the desktop that could have gone by relay asks once, after it was sent', async () => {
  await withProject(async ({ project, reply, calls }) => {
    await reply('plan', {
      plan: plan(),
      refusals: [],
      route: 'desktop',
      registration: registrationOf(project, 'optional')
    })
    await reply('launch', launched('desktop'))
    const result = await execRemoteRun(project, options(project, { id: 'x' }), io)
    assert.equal(result.remote.status, 'launched')
    assert.equal(result.remote.route, 'desktop')
    assert.deepEqual(await calls(), ['plan', 'launch'])
    const text = remoteRunText(result.remote)
    assert.match(text, /lora\/x is being sent to Beta through the Aster desktop \(SLURM\)/u)
    assert.match(
      text,
      /Aster also asked the person to register a mirror on Beta, so later Runs go with their computer off\./u
    )
    const second = await execRemoteRun(project, options(project, { id: 'y' }), io)
    assert.match(remoteRunText(second.remote), /Aster also asked the person/u)
    assert.equal((await mirrorCards(project)).length, 1)
    assert.equal((await mirrorCards(project))[0].mirror.need, 'optional')
  })
})

test('a declined optional registration neither asks again nor mentions it', async () => {
  await withProject(async ({ project, reply }) => {
    await reply('plan', {
      plan: plan(),
      refusals: [],
      registration: registrationOf(project, 'optional')
    })
    await reply('launch', launched())
    await execRemoteRun(project, options(project, { id: 'x' }), io)
    await decideProposal(project, {
      id: 'proposal-1',
      decision: 'rejected',
      note: null,
      by: 'user'
    })
    const again = await execRemoteRun(project, options(project, { id: 'y' }), io)
    assert.equal(again.remote.status, 'launched')
    assert.doesNotMatch(remoteRunText(again.remote), /register a mirror/u)
    assert.equal((await mirrorCards(project)).length, 1)
  })
})

test('a launch that waits for the placement decision raises no mirror card yet', async () => {
  await withProject(async ({ project, reply }) => {
    await reply('plan', {
      plan: plan({
        approval: { needed: true, reasons: ['gpus'], limits: { gpus: 1, seconds: 7200 } }
      }),
      refusals: [],
      registration: registrationOf(project, 'optional')
    })
    const result = await execRemoteRun(project, options(project, { gpus: '4' }), io)
    assert.equal(result.remote.status, 'awaiting-decision')
    assert.equal((await mirrorCards(project)).length, 0)
  })
})

test('a launch through the relay says so, and uses up the approved card that let it through', async () => {
  await withProject(async ({ project, reply }) => {
    await reply('plan', noDesktop(project))
    await execRemoteRun(project, options(project), io)
    await decideProposal(project, {
      id: 'proposal-1',
      decision: 'approved',
      note: null,
      by: 'user'
    })
    // The mirror now exists: the same command is planned through the relay, with no registration.
    await reply('plan', { plan: plan(), refusals: [], route: 'relay' })
    await reply('launch', launched('relay'))
    const result = await execRemoteRun(project, options(project, { id: 'x' }), io)
    assert.equal(result.remote.status, 'launched')
    assert.match(
      remoteRunText(result.remote),
      /lora\/x is being sent to Beta through your relay \(SLURM\)/u
    )
    assert.doesNotMatch(remoteRunText(result.remote), /register a mirror/u)
    const [card] = await mirrorCards(project)
    assert.equal(card.state, 'launched')
    assert.equal(card.launchedRun, 'lora/x')
    // A revoked mirror asks again with a new card instead of pointing at the spent one.
    await reply('plan', noDesktop(project))
    const next = await execRemoteRun(project, options(project), io)
    assert.equal(next.remote.status, 'awaiting-registration')
    assert.equal(next.remote.proposal, 'proposal-2')
  })
})

test('--dry-run shows the route and the offer, and raises no card', async () => {
  await withProject(async ({ project, reply, calls }) => {
    await reply('plan', {
      plan: plan(),
      refusals: [],
      route: 'desktop',
      registration: registrationOf(project, 'optional')
    })
    const desktop = await execRemoteRun(project, options(project, { dryRun: true }), io)
    const text = remoteRunText(desktop.remote)
    assert.match(text, /^Route: through the Aster desktop$/mu)
    assert.match(
      text,
      /^Would ask the person to register a mirror on Beta \(none is registered for this project\)\.$/mu
    )
    assert.match(text, /It would be sent\.$/u)
    assert.equal((await mirrorCards(project)).length, 0)

    await reply('plan', { plan: plan(), refusals: [], route: 'relay' })
    const relay = await execRemoteRun(project, options(project, { dryRun: true }), io)
    assert.match(remoteRunText(relay.remote), /^Route: through your relay$/mu)
    assert.doesNotMatch(remoteRunText(relay.remote), /Would ask the person/u)

    await reply('plan', noDesktop(project))
    const blocked = await execRemoteRun(project, options(project, { dryRun: true }), io)
    assert.match(
      remoteRunText(blocked.remote),
      /Would ask the person to register a mirror on Beta/u
    )
    assert.match(remoteRunText(blocked.remote), /Would be refused:/u)
    assert.equal(remoteRunExitCode(blocked.remote), 1)
    assert.deepEqual(await calls(), ['plan', 'plan', 'plan'])
    assert.equal((await mirrorCards(project)).length, 0)
  })
})

test('a proposal carries a mirror registration, and only a well-formed one', async () => {
  await withProject(async ({ project }) => {
    const base = {
      experiment: 'lora',
      title: 'Register a mirror',
      rationale: 'So Runs go with the computer off.',
      command: 'run exec ...'
    }
    const mirror = registrationOf(project, 'no-desktop')
    const { proposal } = await addProposal(project, { ...base, mirror })
    assert.deepEqual(proposal.mirror, mirror)
    assert.equal(proposal.placement, null)
    assert.deepEqual((await listProposals(project, 'lora')).proposals[0].mirror, mirror)
    assert.equal((await addProposal(project, base)).proposal.mirror, null)
    for (const bad of [
      'text',
      [],
      { ...mirror, schema: 'aster_mirror_request/v2' },
      { ...mirror, digest: 'XYZ' },
      { ...mirror, digest: 'a'.repeat(65) },
      { ...mirror, digest: 'abc' },
      { ...mirror, note: 'x'.repeat(20_000) }
    ]) {
      await assert.rejects(
        addProposal(project, { ...base, mirror: bad }),
        (error) => error.code === 'invalid_argument' && /mirror/u.test(error.message)
      )
    }
  })
})
