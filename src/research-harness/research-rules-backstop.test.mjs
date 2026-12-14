import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { shippedAgentRules } from './research-agent-rules.mjs'
import { createExperiment } from './research-project.mjs'
import {
  backstopAfter,
  backstopBefore,
  checkRules,
  checkRunExecRules,
  manuscriptNumberNotices
} from './research-rules-backstop.mjs'
import { rulesPointerLine } from './research-rules-pointer.mjs'

const cli = path.join(import.meta.dirname, 'cli.mjs')
const manuscript = String.raw`\documentclass{article}
\begin{document}
Our method reaches 83.4 accuracy and improves by 12\% over the baseline.
\end{document}
`

function runCli(args, { cwd, env = {} }) {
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

async function withProject(task) {
  const project = await realpath(await mkdtemp(path.join(os.tmpdir(), 'aster-rules-')))
  try {
    await createExperiment(project, 'lora')
    await writeFile(path.join(project, 'paper', 'main.tex'), manuscript)
    await task(project)
  } finally {
    await rm(project, { recursive: true, force: true })
  }
}

const runCount = async (project) =>
  (await readdir(path.join(project, '.aster/experiments/lora/runs')).catch(() => [])).filter(
    (name) => !name.startsWith('.')
  ).length

test('run exec through the harness is never a launch outside run exec', () => {
  const notices = checkRunExecRules({
    experiment: 'lora',
    argv: ['python', 'train.py', '--lr', '3e-4'],
    cwd: '/work/proj'
  })
  assert.deepEqual(notices, [])
})

test('run exec refuses to start in, or write into, a sealed folder', () => {
  assert.throws(
    () =>
      checkRunExecRules({ experiment: 'lora', argv: ['node', 'x.js'], cwd: '/work/proj/sealed' }),
    (error) =>
      error.code === 'rule_denied' &&
      error.message.startsWith('Not started. Rule sealed-folder-write (deny)') &&
      /Fix: Write the output into the Run instead/u.test(error.message)
  )
  assert.throws(
    () =>
      checkRunExecRules({
        experiment: 'lora',
        argv: ['sh', '-c', 'echo 0.9 > sealed/final.txt'],
        cwd: '/work/proj'
      }),
    (error) => error.code === 'rule_denied' && /sealed-folder-shell-write/u.test(error.message)
  )
  assert.throws(
    () =>
      checkRunExecRules({
        experiment: 'lora',
        argv: ['rm', '-rf', 'data/sealed/labels'],
        cwd: '/work/proj'
      }),
    { code: 'rule_denied' }
  )
})

test('a warn rule is a notice, a shadow rule is silent, and a deny rule refuses', () => {
  const rules = shippedAgentRules().map((rule) =>
    rule.id === 'sealed-folder-write'
      ? { ...rule, level: 'warn' }
      : rule.id === 'sealed-folder-shell-write'
        ? { ...rule, level: 'shadow' }
        : rule
  )
  const notices = checkRunExecRules(
    { experiment: 'lora', argv: ['node', 'x.js'], cwd: '/work/proj/sealed' },
    { rules }
  )
  assert.deepEqual(
    notices.map((notice) => [notice.id, notice.level]),
    [['sealed-folder-write', 'warn']]
  )
  assert.match(notices[0].text, /^Rule sealed-folder-write \(warn\): /u)
  assert.deepEqual(
    checkRunExecRules(
      { experiment: 'lora', argv: ['sh', '-c', 'echo 1 > sealed/a'], cwd: '/work/proj' },
      { rules }
    ),
    []
  )
})

test('manuscript numbers without a claim come back as one notice with the first few places', () => {
  const unbacked = Array.from({ length: 7 }, (_, index) => ({
    file: 'paper/main.tex',
    line: index + 3,
    text: `0.${index}1`,
    context: `We get 0.${index}1 here`
  }))
  const [notice] = manuscriptNumberNotices(unbacked)
  assert.equal(notice.id, 'manuscript-number-without-claim')
  assert.equal(notice.level, 'warn')
  assert.match(notice.detail, /^7 result-like numbers have no claim: paper\/main\.tex:3 0\.01; /u)
  assert.match(notice.detail, /; …$/u)
  assert.equal(notice.detail.split('; ').length, 6)
  assert.match(notice.text, /claim add .* --file paper\/main\.tex/u)
  assert.deepEqual(manuscriptNumberNotices([]), [])
  assert.match(
    manuscriptNumberNotices(unbacked.slice(0, 1))[0].detail,
    /^1 result-like number has no claim/u
  )
})

test('rules check says what a command or a write would hit', () => {
  assert.equal(checkRules({ when: 'run', command: 'python train.py' }).verdict, 'warn')
  assert.equal(checkRules({ when: 'run', command: 'python train.py --help' }).verdict, 'allow')
  assert.equal(checkRules({ when: 'run', command: 'cp a.json sealed/a.json' }).verdict, 'deny')
  const write = checkRules({ when: 'write', path: 'paper/main.tex', content: 'reaches 91.2' })
  assert.equal(write.verdict, 'warn')
  assert.equal(write.matches[0].id, 'manuscript-number-without-claim')
  assert.equal(
    checkRules({ when: 'write', path: 'paper/main.tex', content: 'reaches 91' }).verdict,
    'allow'
  )
})

test('the backstop is off with ASTER_RULES_BACKSTOP=0', async () => {
  const off = { ASTER_RULES_BACKSTOP: '0' }
  assert.deepEqual(
    backstopBefore('run exec', { options: { '--cwd': '/p/sealed' }, passthrough: ['x'] }, off),
    []
  )
  assert.deepEqual(
    await backstopAfter('writing check', { project: '/nowhere', options: {}, result: {} }, off),
    []
  )
  assert.throws(() =>
    backstopBefore('run exec', { options: { '--cwd': '/p/sealed' }, passthrough: ['x'] }, {})
  )
})

test('run exec in a sealed folder is refused before any Run exists', async () => {
  await withProject(async (project) => {
    await mkdir(path.join(project, 'sealed'))
    const refused = await runCli(
      [
        'run',
        'exec',
        '--experiment',
        'lora',
        '--cwd',
        'sealed',
        '--',
        'node',
        '-e',
        'console.log(1)'
      ],
      { cwd: project }
    )
    assert.equal(refused.code, 1)
    assert.match(refused.stderr, /Not started\. Rule sealed-folder-write \(deny\)/u)
    assert.equal(await runCount(project), 0)
    const json = await runCli(
      ['run', 'exec', '--experiment', 'lora', '--cwd', 'sealed', '--json', '--', 'node', '-e', '1'],
      { cwd: project }
    )
    assert.equal(JSON.parse(json.stdout).error.code, 'rule_denied')
    const allowed = await runCli(
      [
        'run',
        'exec',
        '--experiment',
        'lora',
        '--cwd',
        'sealed',
        '--',
        'node',
        '-e',
        'console.log(1)'
      ],
      { cwd: project, env: { ASTER_RULES_BACKSTOP: '0' } }
    )
    assert.equal(allowed.code, 0, allowed.stderr)
    assert.equal(await runCount(project), 1)
  })
})

test('writing check and verify --paper note numbers no claim backs, and keep their result', async () => {
  await withProject(async (project) => {
    const text = await runCli(['writing', 'check'], { cwd: project })
    assert.equal(text.code, 0, text.stderr)
    assert.match(text.stderr, /\[aster\] Rule manuscript-number-without-claim \(warn\)/u)
    assert.match(
      text.stderr,
      /2 result-like numbers have no claim: paper\/main\.tex:3 83\.4; paper\/main\.tex:3 12\\%/u
    )
    assert.doesNotMatch(text.stdout, /Rule manuscript/u)
    assert.match(text.stdout, /\nRules: aster skills get aster-writing\n$/u)
    const json = await runCli(['writing', 'check', '--json'], { cwd: project })
    const body = JSON.parse(json.stdout)
    assert.equal(body.ok, true)
    assert.equal(body.rules[0].id, 'manuscript-number-without-claim')
    assert.equal(body.rules[0].level, 'warn')
    const verify = await runCli(['verify', '--paper', '--json'], { cwd: project })
    assert.equal(JSON.parse(verify.stdout).rules[0].id, 'manuscript-number-without-claim')
    const quiet = await runCli(['writing', 'check', '--json'], {
      cwd: project,
      env: { ASTER_RULES_BACKSTOP: '0' }
    })
    assert.equal(JSON.parse(quiet.stdout).rules, undefined)
    const plain = await runCli(['verify'], { cwd: project })
    assert.doesNotMatch(plain.stderr, /Rule manuscript/u)
  })
})

test('rules check runs from the CLI and exits 1 on a deny', async () => {
  await withProject(async (project) => {
    const warned = await runCli(['rules', 'check', '--command', 'nohup python train.py &'], {
      cwd: project
    })
    assert.equal(warned.code, 0)
    assert.match(warned.stdout, /^Verdict: warn\nRule launch-outside-run-exec \(warn\)/u)
    assert.match(warned.stdout, /-- nohup python train\.py\n/u)
    const denied = await runCli(
      ['rules', 'check', '--command', 'echo 1 > sealed/a.txt', '--json'],
      { cwd: project }
    )
    assert.equal(denied.code, 1)
    assert.equal(JSON.parse(denied.stdout).verdict, 'deny')
    const both = await runCli(['rules', 'check'], { cwd: project })
    assert.equal(both.code, 1)
    assert.match(both.stderr, /exactly one of --command or --path/u)
  })
})

test('relevant commands end their text output with a pointer to the skill that holds the rules', async () => {
  assert.equal(
    rulesPointerLine('run exec'),
    'Rules: aster skills get aster-runs --reference launch-with-run-exec'
  )
  assert.equal(
    rulesPointerLine('run finish'),
    'Rules: aster skills get aster-runs --reference when-a-run-ends'
  )
  assert.equal(rulesPointerLine('verify'), 'Rules: aster skills get aster-review')
  assert.equal(rulesPointerLine('claim add'), 'Rules: aster skills get aster-core')
  assert.equal(rulesPointerLine('plan check'), 'Rules: aster skills get aster-experiment-design')
  assert.equal(rulesPointerLine('writing check'), 'Rules: aster skills get aster-writing')
  assert.equal(rulesPointerLine('figures run'), 'Rules: aster skills get aster-figures')
  assert.equal(rulesPointerLine('rebuttal new'), 'Rules: aster skills get aster-rebuttal')
  assert.equal(rulesPointerLine('run list'), null)
  await withProject(async (project) => {
    const exec = await runCli(
      ['run', 'exec', '--experiment', 'lora', '--', 'node', '-e', 'console.log(1)'],
      { cwd: project }
    )
    assert.ok(
      exec.stderr
        .trimEnd()
        .endsWith('\nRules: aster skills get aster-runs --reference launch-with-run-exec')
    )
    const scan = await runCli(['claim', 'scan'], { cwd: project })
    assert.ok(scan.stdout.trimEnd().endsWith('\nRules: aster skills get aster-core'))
    const json = await runCli(['claim', 'scan', '--json'], { cwd: project })
    assert.doesNotMatch(json.stdout, /Rules:/u)
    const list = await runCli(['run', 'list'], { cwd: project })
    assert.doesNotMatch(list.stdout, /Rules:/u)
  })
})
