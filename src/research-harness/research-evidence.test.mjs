import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { readCatalog } from './research-catalog.mjs'
import { evidenceFor, runStages } from './research-evidence.mjs'
import { listRuns } from './research-project-context.mjs'
import { buildResearchStateBrief } from './research-state-brief.mjs'

const cli = path.join(import.meta.dirname, 'cli.mjs')
const quietAgent = {
  ORCA_AGENT_SESSION_ID: '',
  ORCA_TERMINAL_HANDLE: '',
  ORCA_PANE_KEY: '',
  ORCA_AGENT_PANE: '',
  CLAUDECODE: '',
  CLAUDE_CODE_ENTRYPOINT: '',
  CLAUDE_CODE_SESSION_ID: '',
  CODEX_THREAD_ID: '',
  CODEX_SANDBOX: '',
  AI_AGENT: '',
  ASTER_RULES_BACKSTOP: '0'
}

function harness(project, args, { allowFailure = false } = {}) {
  // Why before `--`: whatever follows it is the launched command's own arguments.
  const split = args.indexOf('--')
  const own = split === -1 ? args : args.slice(0, split)
  const passthrough = split === -1 ? [] : args.slice(split)
  const result = spawnSync(
    process.execPath,
    [cli, ...own, '--project', project, '--json', ...passthrough],
    {
      encoding: 'utf8',
      cwd: project,
      env: { ...process.env, ...quietAgent }
    }
  )
  if (!allowFailure && result.status !== 0) {
    throw new Error(`${args.join(' ')} failed: ${result.stdout}${result.stderr}`)
  }
  return { status: result.status, json: result.stdout ? JSON.parse(result.stdout) : null }
}

// A real project: a git repo (so run exec records a commit), the harness records, a manuscript.
async function realProject(task) {
  const project = await mkdtemp(path.join(os.tmpdir(), 'aster-evidence-'))
  try {
    const git = (...args) =>
      execFileSync('git', ['-C', project, ...args], {
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 't',
          GIT_AUTHOR_EMAIL: 't@example.invalid',
          GIT_COMMITTER_NAME: 't',
          GIT_COMMITTER_EMAIL: 't@example.invalid'
        }
      })
    git('init', '-q')
    await writeFile(path.join(project, 'train.py'), 'print("hello")\n')
    harness(project, ['init'])
    harness(project, ['experiment', '--name', 'main'])
    await writeFile(
      path.join(project, 'paper', 'main.tex'),
      'Our model reaches 88.1\\% accuracy.\n'
    )
    git('add', '-A')
    git('commit', '-q', '-m', 'start')
    await task(project)
  } finally {
    await rm(project, { recursive: true, force: true })
  }
}

const metricsProgram =
  'console.log("ASTER_METRIC " + JSON.stringify({ step: 1, split: "val", metrics: { acc: 0.881 } }))'

function exec(project, id, program) {
  return harness(
    project,
    [
      'run',
      'exec',
      '--experiment',
      'main',
      '--name',
      id,
      '--id',
      id,
      '--',
      process.execPath,
      '-e',
      program
    ],
    { allowFailure: true }
  )
}

async function stageOf(project, ref) {
  return (await evidenceFor(project, ref)).stage
}

test('a real run climbs reported, measured, verified, and goes stale when its record changes', async () => {
  await realProject(async (project) => {
    // reported: the harness itself saw the exit, but no metrics exist.
    exec(project, 'bare', 'process.exit(0)')
    const bare = await evidenceFor(project, 'main/bare')
    assert.equal(bare.stage, 'reported')
    assert.equal(bare.label, 'Run · reported')
    assert.deepEqual(
      bare.basis.map((item) => item.kind),
      ['run_exit']
    )
    assert.equal(bare.basis[0].ref, 'main/bare')
    assert.match(bare.basis[0].hash, /^[0-9a-f]{64}$/u)

    // measured: the metrics file has data.
    exec(project, 'seed-1', metricsProgram)
    const measured = await evidenceFor(project, 'main/seed-1')
    assert.equal(measured.stage, 'measured')
    assert.deepEqual(
      measured.basis.map((item) => item.kind),
      ['run_exit', 'metrics_file']
    )
    assert.equal(measured.basis[1].ref, '.aster/experiments/main/runs/seed-1/metrics.jsonl')

    // verified: a claim that cites it passed the audit.
    harness(project, [
      'claim',
      'add',
      '--text',
      'Our model reaches 88.1% accuracy',
      '--run',
      'main/seed-1',
      '--metric',
      'acc',
      '--file',
      'paper/main.tex',
      '--format',
      'percent:1'
    ])
    const verified = await evidenceFor(project, 'main/seed-1')
    assert.equal(verified.stage, 'verified')
    assert.deepEqual(
      verified.basis.map((item) => item.kind),
      ['run_exit', 'metrics_file', 'claim_audit']
    )
    assert.equal(verified.basis[2].ref, 'claim:claim-1')
    const claim = await evidenceFor(project, 'claim:claim-1')
    assert.equal(claim.stage, 'audited')
    assert.equal(claim.label, 'Claim · audited')

    // The CLI says the same, in text and JSON.
    assert.equal(harness(project, ['evidence', 'main/seed-1']).json.stage, 'verified')
    const text = spawnSync(
      process.execPath,
      [cli, 'evidence', 'main/seed-1', '--project', project],
      {
        encoding: 'utf8',
        env: { ...process.env, ...quietAgent }
      }
    ).stdout
    assert.match(text, /main\/seed-1: Run · verified/u)
    assert.match(text, /run_exit main\/seed-1 sha256:/u)

    // Every list carries the stage: run list, claim audit, the state brief.
    const listed = (await listRuns(project)).runs
    assert.deepEqual(Object.fromEntries(listed.map((run) => [run.id, run.stage])), {
      bare: 'reported',
      'seed-1': 'verified'
    })
    assert.equal(harness(project, ['claim', 'audit']).json.claims[0].stage, 'audited')
    const brief = (await buildResearchStateBrief(project)).markdown
    assert.match(brief, /seed-1[^\n]*Run · verified/u)
    assert.match(brief, /\| claim-1 \|[^\n]*\| verified \| audited \|/u)

    // stale: the commit recorded in the Run changes after it was verified.
    const manifestPath = path.join(project, '.aster/experiments/main/runs/seed-1/run.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    manifest.code.commit = 'f'.repeat(40)
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    const stale = await evidenceFor(project, 'main/seed-1')
    assert.equal(stale.stage, 'stale')
    assert.equal(harness(project, ['claim', 'audit']).json.claims[0].status, 'stale')
    assert.match(
      harness(project, ['claim', 'audit']).json.claims[0].reasons.join(' '),
      /record changed since the claim was recorded \(commit\)/u
    )
    assert.equal(await stageOf(project, 'claim:claim-1'), 'linked')

    // Accepting the new record re-verifies it.
    harness(project, ['claim', 'refresh', '--id', 'claim-1'])
    assert.equal(await stageOf(project, 'main/seed-1'), 'verified')
    assert.equal(await stageOf(project, 'claim:claim-1'), 'audited')
  })
})

test('the config file counts too: changing it after verification makes the Run stale', async () => {
  await realProject(async (project) => {
    await writeFile(path.join(project, 'cfg.json'), '{"lr":0.1}\n')
    harness(project, [
      'run',
      'exec',
      '--experiment',
      'main',
      '--id',
      'cfg-run',
      '--name',
      'cfg-run',
      '--config',
      'cfg.json',
      '--',
      process.execPath,
      '-e',
      metricsProgram
    ])
    harness(project, [
      'claim',
      'add',
      '--text',
      'x',
      '--run',
      'main/cfg-run',
      '--metric',
      'acc',
      '--file',
      'paper/main.tex'
    ])
    assert.equal(await stageOf(project, 'main/cfg-run'), 'verified')
    await writeFile(
      path.join(project, '.aster/experiments/main/runs/cfg-run/config.json'),
      '{"lr":0.2}\n'
    )
    assert.equal(await stageOf(project, 'main/cfg-run'), 'stale')
  })
})

test('an agent finishing a Run by report never raises its stage', async () => {
  await realProject(async (project) => {
    harness(project, ['new-run', '--experiment', 'main', '--name', 'by-hand', '--id', 'by-hand'])
    assert.equal(await stageOf(project, 'main/by-hand'), 'planned')
    harness(project, ['run', 'log-metric', '--run', 'main/by-hand', '--split', 'val', 'acc=0.881'])
    harness(project, [
      'run',
      'finish',
      '--run',
      'main/by-hand',
      '--status',
      'succeeded',
      '--exit-code',
      '0'
    ])
    const answer = await evidenceFor(project, 'main/by-hand')
    // The words "succeeded" and exit 0 are in run.json, but run exec did not capture them.
    assert.equal(answer.stage, 'launched')
    assert.equal(
      answer.basis.some((item) => item.kind === 'run_exit'),
      false
    )
    assert.match(answer.reason, /not captured by run exec/u)
    // A claim citing it can be audited as a number, but neither it nor the Run climbs.
    harness(project, [
      'claim',
      'add',
      '--text',
      'x',
      '--run',
      'main/by-hand',
      '--metric',
      'acc',
      '--file',
      'paper/main.tex'
    ])
    assert.equal(await stageOf(project, 'main/by-hand'), 'launched')
    assert.equal(await stageOf(project, 'claim:claim-1'), 'linked')
  })
})

test('failed, cancelled and unknown refs', async () => {
  await realProject(async (project) => {
    exec(project, 'broken', 'process.exit(3)')
    const failed = await evidenceFor(project, 'main/broken')
    assert.equal(failed.stage, 'failed')
    assert.equal(failed.basis[0].kind, 'run_exit')
    await assert.rejects(evidenceFor(project, 'main/nope'), { code: 'run_not_found' })
    await assert.rejects(evidenceFor(project, 'claim:claim-9'), { code: 'run_not_found' })
    const missing = harness(project, ['evidence', 'main/nope'], { allowFailure: true })
    assert.equal(missing.status, 1)
    assert.equal(missing.json.ok, false)
  })
})

test('a claim with no evidence matching a Run is proposed, and runStages reads many Runs at once', async () => {
  await realProject(async (project) => {
    exec(project, 'seed-1', metricsProgram)
    const catalog = await readCatalog(project)
    assert.equal(catalog.experiments[0].runs.length, 1)
    const { paths } = await (
      await import('./research-run-manifest.mjs')
    ).resolveRunReference(project, 'main/seed-1')
    const stages = await runStages(project, [
      { ref: 'main/seed-1', paths },
      {
        ref: 'main/ghost',
        paths: {
          ...paths,
          manifest: path.join(project, 'no.json'),
          metrics: path.join(project, 'no.jsonl')
        }
      }
    ])
    assert.equal(stages.get('main/seed-1'), 'measured')
    assert.equal(stages.get('main/ghost'), 'planned')
  })
})
