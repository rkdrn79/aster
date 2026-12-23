import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { researchStateChanges, researchStateFingerprint } from './research-state-brief.mjs'

const cli = path.join(import.meta.dirname, 'cli.mjs')
// The harness records agent identity from these; the user records proposals' decisions.
const userEnvironment = {
  ORCA_AGENT_SESSION_ID: '',
  ORCA_TERMINAL_HANDLE: '',
  ORCA_PANE_KEY: '',
  ORCA_AGENT_PANE: '',
  CLAUDECODE: '',
  CLAUDE_CODE_ENTRYPOINT: '',
  CLAUDE_CODE_SESSION_ID: '',
  CODEX_THREAD_ID: '',
  CODEX_SANDBOX: '',
  AI_AGENT: ''
}

function startCli(args, { cwd, env = {} }) {
  const child = spawn(process.execPath, [cli, ...args], {
    cwd,
    env: { ...process.env, ...userEnvironment, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => (stdout += chunk))
  child.stderr.on('data', (chunk) => (stderr += chunk))
  const done = new Promise((resolve) => {
    child.on('close', (code) => resolve({ code, stdout, stderr }))
  })
  return { child, done }
}

async function run(args, options) {
  const result = await startCli(args, options).done
  assert.equal(result.code, 0, `${args.join(' ')}\n${result.stderr}${result.stdout}`)
  return result
}

async function runJson(args, options) {
  const result = await startCli([...args, '--json'], options).done
  return { ...result, body: JSON.parse(result.stdout.trim().split('\n').at(-1)) }
}

async function withProject(task) {
  const project = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-state-brief-')))
  try {
    await run(['init'], { cwd: project })
    await run(['experiment', '--name', 'LoRA rank'], { cwd: project })
    await task(project)
  } finally {
    await rm(project, { recursive: true, force: true })
  }
}

async function finishedRun(project, id, value) {
  const metric = JSON.stringify({ step: 1, split: 'val', metrics: { acc: value } })
  await run(
    [
      'run',
      'exec',
      '--experiment',
      'lora-rank',
      '--id',
      id,
      '--name',
      `seed ${id}`,
      '--',
      process.execPath,
      '-e',
      `console.log(${JSON.stringify(`ASTER_METRIC ${metric}`)})`
    ],
    { cwd: project }
  )
}

/** A Run that is still running, through `run exec`; `stop` lets its command exit. */
async function runningRun(project, id) {
  const stopFile = path.join(project, `${id}.stop`)
  const started = startCli(
    [
      'run',
      'exec',
      '--experiment',
      'lora-rank',
      '--id',
      id,
      '--name',
      `seed ${id}`,
      '--',
      process.execPath,
      '-e',
      `const fs = require('node:fs'); const t = setInterval(() => fs.existsSync(${JSON.stringify(stopFile)}) && clearInterval(t), 50)`
    ],
    { cwd: project }
  )
  const stop = async () => {
    await writeFile(stopFile, '')
    await started.done
  }
  for (let attempt = 0; attempt < 100; attempt++) {
    const listed = await runJson(['run', 'list'], { cwd: project })
    if (listed.body.runs?.some((entry) => entry.id === id && entry.state === 'running')) {
      return stop
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  await stop()
  throw new Error('the Run never started')
}

test('state brief reads Runs, jobs, claims, decisions and notes from the records', async () => {
  await withProject(async (project) => {
    await finishedRun(project, 'seed-1', 0.91)
    await run(
      [
        'claim',
        'add',
        '--id',
        'lora-acc',
        '--text',
        'LoRA reaches 0.91 accuracy',
        '--run',
        'lora-rank/seed-1',
        '--metric',
        'acc',
        '--split',
        'val'
      ],
      { cwd: project }
    )
    await run(
      ['loop', 'note', '--experiment', 'lora-rank', '--kind', 'decision', '--text', 'keep r16'],
      { cwd: project }
    )
    await run(
      [
        'proposal',
        'add',
        '--experiment',
        'lora-rank',
        '--title',
        'Try r32',
        '--rationale',
        'more capacity',
        '--command',
        'python train.py --r 32'
      ],
      { cwd: project }
    )
    await run(
      ['proposal', 'decide', '--id', 'proposal-1', '--decision', 'approved', '--by', 'user'],
      { cwd: project }
    )
    await run(['state', 'note', '--section', 'goal', '--text', 'Show r16 matches full tuning'], {
      cwd: project
    })
    const stop = await runningRun(project, 'seed-2')
    try {
      const { body } = await runJson(['state', 'brief'], { cwd: project })
      assert.equal(body.ok, true)
      const { markdown, brief, saved } = body
      assert.equal(body.path, path.join(project, '.aster', 'local', 'state', 'brief.md'))
      assert.match(markdown, /## Goal and phase\nShow r16 matches full tuning/u)
      assert.match(markdown, /- \*\*LoRA rank\*\* \(`lora-rank`/u)
      assert.match(markdown, /seed-1 "seed seed-1" succeeded \(exit 0\)/u)
      assert.match(markdown, /## Running jobs and watches\n- lora-rank\/seed-2 running since /u)
      // The status is the claim audit's own (mismatch here: the manuscript does not state it).
      assert.match(markdown, /\| lora-acc \| 0\.91 \| lora-rank\/seed-1 val\/acc \| mismatch \|/u)
      assert.match(markdown, /lora-rank loop decision-1: keep r16/u)
      assert.match(markdown, /lora-rank proposal proposal-1: approved by user: Try r32/u)
      assert.match(markdown, /Not filled yet: assumptions, dead-ends, open-questions, next-step/u)
      assert.match(
        markdown,
        /one assumption per line as `UNVERIFIED: <claim> — <basis>; check: <command>`/u
      )
      assert.match(markdown, /Watches: not readable from here/u)
      assert.deepEqual(
        brief.runningJobs.map((entry) => entry.ref),
        ['lora-rank/seed-2']
      )
      assert.equal(brief.claims.summary.total, 1)
      assert.equal(brief.notes.goal.text, 'Show r16 matches full tuning')
      // The latest copy sits in the git-ignored local state folder.
      assert.equal(saved.markdown, '.aster/local/state/brief.md')
      assert.equal(await readFile(path.join(project, saved.markdown), 'utf8'), markdown)
      assert.match(
        await readFile(path.join(project, '.aster', '.gitignore'), 'utf8'),
        /^local\/$/mu
      )
    } finally {
      await stop()
    }
  })
})

test('state brief stays under --max-chars, dropping the oldest finished Runs first', async () => {
  await withProject(async (project) => {
    for (let index = 1; index <= 24; index++) {
      await run(
        [
          'new-run',
          '--experiment',
          'lora-rank',
          '--id',
          `sweep-${String(index).padStart(2, '0')}`,
          '--name',
          `sweep point ${index} with a deliberately long descriptive name`
        ],
        { cwd: project }
      )
    }
    const full = (await runJson(['state', 'brief'], { cwd: project })).body
    assert.ok(full.markdown.length > 2000)
    const { body } = await runJson(['state', 'brief', '--max-chars', '2000'], { cwd: project })
    assert.ok(body.markdown.length <= 2000, `${body.markdown.length} chars`)
    assert.match(body.markdown, /older Runs left out/u)
    assert.match(body.markdown, /Full state: `aster research state brief --json`/u)
    assert.ok(body.brief.trimmed.olderItemsLeftOut > 0)
    // The JSON keeps every Run up to BRIEF_RUNS_PER_EXPERIMENT (30); only the Markdown is trimmed.
    assert.equal(body.brief.experiments[0].runs.length, 24)
  })
})

test('state note fills and clears agent sections; --code-facts-only leaves them out', async () => {
  await withProject(async (project) => {
    await run(['state', 'note', '--section', 'next-step', '--text', 'Run seeds 2-3'], {
      cwd: project
    })
    await run(['state', 'note', '--section', 'dead-ends', '--text', 'r4 diverges'], {
      cwd: project
    })
    const assumption =
      'UNVERIFIED: val split has no test overlap — same seed; check: python check_split.py'
    await run(['state', 'note', '--section', 'assumptions', '--text', assumption], {
      cwd: project
    })
    const notes = JSON.parse(
      await readFile(path.join(project, '.aster', 'local', 'state', 'notes.json'), 'utf8')
    )
    assert.deepEqual(Object.keys(notes.sections).sort(), ['assumptions', 'dead-ends', 'next-step'])
    const brief = (await runJson(['state', 'brief'], { cwd: project })).body.markdown
    assert.match(brief, /## Next step\nRun seeds 2-3/u)
    assert.match(brief, /## Dead ends\nr4 diverges/u)
    assert.match(brief, /## Assumptions to verify\nUNVERIFIED: val split has no test overlap/u)
    const facts = (await runJson(['state', 'brief', '--code-facts-only'], { cwd: project })).body
    assert.doesNotMatch(facts.markdown, /Run seeds 2-3/u)
    assert.equal(facts.brief.codeFactsOnly, true)
    await run(['state', 'note', '--section', 'next-step', '--clear'], { cwd: project })
    assert.doesNotMatch(
      (await runJson(['state', 'brief'], { cwd: project })).body.markdown,
      /Run seeds 2-3/u
    )
    const refused = await runJson(['state', 'note', '--section', 'mood', '--text', 'x'], {
      cwd: project
    })
    assert.equal(refused.body.error.code, 'invalid_argument')
  })
})

test('state brief quotes the last user request from a Claude transcript', async () => {
  await withProject(async (project) => {
    const claudeHome = path.join(project, 'claude-home')
    const session = '5f3c2a1e-8d7b-4c39-9a1e-2b6f0d4c8e71'
    await mkdir(path.join(claudeHome, 'projects', 'repo'), { recursive: true })
    const lines = [
      { type: 'user', message: { role: 'user', content: 'Plot the sweep' } },
      {
        type: 'assistant',
        message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] }
      },
      { type: 'user', message: { role: 'user', content: 'Compare r16 and r32 on val' } },
      {
        type: 'user',
        message: { role: 'user', content: [{ type: 'tool_result', content: 'files' }] }
      },
      { type: 'user', isMeta: true, message: { role: 'user', content: 'Caveat: meta' } }
    ]
    await writeFile(
      path.join(claudeHome, 'projects', 'repo', `${session}.jsonl`),
      `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`
    )
    const { body } = await runJson(['state', 'brief', '--session', session], {
      cwd: project,
      env: { CLAUDE_CONFIG_DIR: claudeHome }
    })
    assert.match(body.markdown, /## Last user request\n> Compare r16 and r32 on val/u)
    assert.equal(body.brief.lastUserRequest.text, 'Compare r16 and r32 on val')
  })
})

test('the fingerprint names the task boundaries a turn crossed', async () => {
  await withProject(async (project) => {
    const before = await researchStateFingerprint(project)
    await finishedRun(project, 'seed-1', 0.5)
    await run(
      [
        'claim',
        'add',
        '--id',
        'acc',
        '--text',
        'acc',
        '--run',
        'lora-rank/seed-1',
        '--metric',
        'acc',
        '--split',
        'val'
      ],
      { cwd: project }
    )
    const after = await researchStateFingerprint(project)
    assert.deepEqual(researchStateChanges(before, after), [
      'Run lora-rank/seed-1 launched',
      'claim acc added'
    ])
    assert.deepEqual(researchStateChanges(after, await researchStateFingerprint(project)), [])
  })
})
