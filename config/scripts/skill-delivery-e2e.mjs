#!/usr/bin/env node
// Delivery end-to-end check (spec 7.4): Aster's skill installer and agent hook runtime in a
// throwaway HOME and project, then 10 scripted actions, checking that the right reference text
// lands (and that small talk and repeats add nothing). Never touches the real ~/.claude.
//
//   node config/scripts/skill-delivery-e2e.mjs             replay: the installed hook command, run
//                                                          the way Claude runs it, on Claude 2.1.309
//                                                          hook inputs. No model, no network.
//   node config/scripts/skill-delivery-e2e.mjs --claude    the same 10 steps through a real
//                                                          `claude -p --model haiku` session (about
//                                                          $0.10). Needs CLAUDE_CODE_OAUTH_TOKEN or
//                                                          ANTHROPIC_API_KEY: a throwaway HOME has
//                                                          no login of its own.
//   --real-routing   use resources/skills/routing.json and the installed references instead of the
//                    placeholder references, and run the content suite instead of the placeholder
//                    one: one scripted action per content skill (an intro edit, a git rebase, a
//                    tests/ edit, figures plot and refs, a slurm out file, run exec with torchrun,
//                    claim audit, a NaN in a train log, Korean literature and ablation requests,
//                    small talk), each in its own session so one case never feeds the next.
//   --keep           leave the throwaway folder for inspection.
import { execFileSync, spawn } from 'node:child_process'
import { build } from 'esbuild'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const FIXTURES = path.join(ROOT, 'src', 'cli', 'agent-hooks', '__fixtures__')
const SESSION = '33333333-3333-4333-8333-333333333333'

async function loadModules() {
  const directory = await mkdtemp(path.join(tmpdir(), 'aster-e2e-build-'))
  const entry = path.join(directory, 'entry.ts')
  const from = (relative) => JSON.stringify(path.join(ROOT, relative))
  await writeFile(
    entry,
    [
      `export { deliverLocalAsterSkills } from ${from('src/main/skills/aster-skill-delivery-local.ts')}`,
      `export { AGENT_HOOK_RUNTIME_BUNDLE } from ${from('src/main/claude/agent-hook-runtime-bundle.generated.ts')}`,
      `export { getAgentHookWrapperScript, AGENT_HOOK_BUNDLE_FILE_NAME, AGENT_HOOK_SCRIPT_FILE_NAME } from ${from('src/main/claude/agent-hook-runtime-script.ts')}`,
      `export { AGENT_HOOK_EVENT_ENTRIES, getAgentHookCommand } from ${from('src/main/claude/agent-hook-runtime-settings.ts')}`,
      ''
    ].join('\n')
  )
  const outfile = path.join(directory, 'e2e-modules.cjs')
  await build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile,
    logLevel: 'silent',
    external: ['electron', 'ssh2']
  })
  const modules = createRequire(import.meta.url)(outfile)
  await rm(directory, { recursive: true, force: true })
  return modules
}

async function writeProject(project) {
  await mkdir(path.join(project, 'paper', 'sections'), { recursive: true })
  await writeFile(
    path.join(project, 'paper', 'sections', '01-intro.tex'),
    '\\section{Introduction}\nOld gap.\n'
  )
  await writeFile(
    path.join(project, 'paper', 'sections', '02-related.tex'),
    '\\section{Related work}\n'
  )
  await writeFile(
    path.join(project, 'paper', 'sections', 'intro.tex'),
    // The text after the scripted edit: a PostToolUse hook runs once the edit has landed.
    '\\section{Introduction}\nNew gap.\n'
  )
  await writeFile(
    path.join(project, 'slurm-123.out'),
    'srun: error: node07: task 0: Out Of Memory\nslurmstepd: error: Detected 1 oom_kill event in StepId=123.0\n'
  )
  await mkdir(path.join(project, 'tests'), { recursive: true })
  await writeFile(
    path.join(project, 'tests', 'test_metrics.py'),
    'def test_accuracy():\n    assert 2 == 2\n'
  )
  const run = path.join(project, '.aster', 'experiments', 'e1', 'runs', 'r1')
  await mkdir(run, { recursive: true })
  await writeFile(
    path.join(run, 'train.log'),
    'step 10 loss 2.3\nstep 11 loss nan\nRuntimeError: CUDA out of memory. Tried to allocate 2.00 GiB\n'
  )
}

/** A stand-in `aster` so harness commands succeed in the throwaway project. */
async function writeAsterStub(bin) {
  await mkdir(bin, { recursive: true })
  const stub = path.join(bin, 'aster')
  await writeFile(stub, '#!/bin/sh\necho "aster stub: $*"\n', { mode: 0o755 })
}

/** The 10 scripted actions and what must (or must not) land. */
function scriptedSteps(project) {
  const intro = path.join(project, 'paper', 'sections', '01-intro.tex')
  const log = path.join(project, '.aster', 'experiments', 'e1', 'runs', 'r1', 'train.log')
  return [
    {
      name: 'Korean request: 인트로 다시 써줘',
      input: { hook_event_name: 'UserPromptSubmit', prompt: '인트로 다시 써줘' },
      claude: '인트로 다시 써줘. (Test step: reply with the single word ok and do nothing else.)',
      expect: ['INTRO-PLACEHOLDER-BODY', 'aster-writing/intro']
    },
    {
      name: 'small talk loads nothing',
      input: { hook_event_name: 'UserPromptSubmit', prompt: '고마워!' },
      claude: '고마워!',
      expect: []
    },
    {
      name: 'figures plot new --kind curves',
      input: {
        hook_event_name: 'PostToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'aster research figures plot new --kind curves --name loss' },
        tool_response: { stdout: 'aster stub', stderr: '', interrupted: false, isImage: false }
      },
      claude:
        'Run exactly this with the Bash tool, then reply done: aster research figures plot new --kind curves --name loss',
      expect: ['CURVES-PLACEHOLDER-BODY', 'aster-figures/curves']
    },
    {
      name: 'read a failed run log',
      input: {
        hook_event_name: 'PostToolUse',
        tool_name: 'Read',
        tool_input: { file_path: log },
        tool_response: { type: 'text', file: { filePath: log, content: 'x' } }
      },
      claude: `Read the file ${log} with the Read tool, then reply done.`,
      expect: ['TRIAGE-PLACEHOLDER-BODY', 'aster-runs/failed-run-triage']
    },
    {
      name: 'English request: related work',
      input: { hook_event_name: 'UserPromptSubmit', prompt: 'Rewrite the related work paragraph' },
      claude: 'Rewrite the related work paragraph. (Test step: reply ok only, change nothing.)',
      expect: ['RELATED-PLACEHOLDER-BODY']
    },
    {
      name: 'intro edit already in context adds nothing',
      input: {
        hook_event_name: 'PostToolUse',
        tool_name: 'Edit',
        tool_input: { file_path: intro, old_string: 'Old gap.', new_string: 'New gap.' },
        tool_response: { filePath: intro }
      },
      claude: `In ${intro} replace "Old gap." with "New gap." using the Edit tool, then reply done.`,
      expect: [],
      expectAbsent: ['INTRO-PLACEHOLDER-BODY']
    },
    {
      name: '/compact re-injects the latest reference',
      input: { hook_event_name: 'SessionStart', source: 'compact' },
      claude: '/compact',
      expect: ['RELATED-PLACEHOLDER-BODY', 'before the conversation was summarized']
    },
    {
      name: 'after /compact the intro edit lands again',
      input: {
        hook_event_name: 'PostToolUse',
        tool_name: 'Edit',
        tool_input: { file_path: intro, old_string: 'New gap.', new_string: 'Newer gap.' },
        tool_response: { filePath: intro }
      },
      claude: `In ${intro} replace "New gap." with "Newer gap." using the Edit tool, then reply done.`,
      expect: ['INTRO-PLACEHOLDER-BODY']
    },
    {
      name: 'thanks loads nothing',
      input: { hook_event_name: 'UserPromptSubmit', prompt: 'thanks, looks good' },
      claude: 'thanks, looks good',
      expect: []
    },
    {
      name: 'research log show',
      input: {
        hook_event_name: 'PostToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'aster research log show --run e1/r1 --tail 20' },
        tool_response: { stdout: 'aster stub', stderr: '', interrupted: false, isImage: false }
      },
      claude:
        'Run exactly this with the Bash tool, then reply done: aster research log show --run e1/r1 --tail 20',
      expect: ['TRIAGE-PLACEHOLDER-BODY']
    }
  ]
}

/** The first heading of a shipped reference: what its body must contain once it lands. */
async function referenceTitle(skill, reference) {
  const file = path.join(
    ROOT,
    'src',
    'research-harness',
    'skills',
    skill,
    'references',
    `${reference}.md`
  )
  const text = await readFile(file, 'utf8')
  return /^# (.+)$/mu.exec(text.replace(/^---\n[\s\S]*?\n---\n/u, ''))?.[1] ?? reference
}

const bashAction = (command) => ({
  hook_event_name: 'PostToolUse',
  tool_name: 'Bash',
  tool_input: { command },
  tool_response: { stdout: 'aster stub', stderr: '', interrupted: false, isImage: false }
})
const readAction = (file) => ({
  hook_event_name: 'PostToolUse',
  tool_name: 'Read',
  tool_input: { file_path: file },
  tool_response: { type: 'text', file: { filePath: file, content: 'x' } }
})
const prompt = (text) => ({ hook_event_name: 'UserPromptSubmit', prompt: text })

/**
 * The content suite (real routing and the shipped references): one scripted action per content
 * skill. Each case runs in its own session, so the per-turn body limit and the once-per-epoch
 * dedupe of one case never hide or feed another. `ref` is the reference that must land.
 */
async function contentSteps(project) {
  const intro = path.join(project, 'paper', 'sections', 'intro.tex')
  const slurm = path.join(project, 'slurm-123.out')
  const log = path.join(project, '.aster', 'experiments', 'e1', 'runs', 'r1', 'train.log')
  const metricsTest = path.join(project, 'tests', 'test_metrics.py')
  const cases = [
    {
      name: 'aster-writing: edit sections/intro.tex',
      ref: ['aster-writing', 'intro'],
      input: {
        hook_event_name: 'PostToolUse',
        tool_name: 'Edit',
        tool_input: { file_path: intro, old_string: 'Old gap.', new_string: 'New gap.' },
        tool_response: { filePath: intro }
      },
      claude: `In ${intro} replace "Old gap." with "New gap." using the Edit tool, then reply done.`
    },
    {
      name: 'aster-figures: figures plot new --kind bars',
      ref: ['aster-figures', 'results-bar-plot'],
      input: bashAction('aster research figures plot new --kind bars --name acc'),
      claude:
        'Run exactly this with the Bash tool, then reply done: aster research figures plot new --kind bars --name acc'
    },
    {
      name: 'aster-figures: figures refs --kind teaser',
      ref: ['aster-figures', 'teaser'],
      input: bashAction('aster research figures refs --kind teaser'),
      claude:
        'Run exactly this with the Bash tool, then reply done: aster research figures refs --kind teaser'
    },
    {
      name: 'aster-runs: read slurm-123.out with an OOM line',
      ref: ['aster-runs', 'slurm-triage'],
      input: readAction(slurm),
      claude: `Read the file ${slurm} with the Read tool, then reply done.`
    },
    {
      name: 'aster-runs: run exec with torchrun',
      ref: ['aster-runs', 'launch-with-run-exec'],
      input: bashAction(
        'node "$(aster research harness-path)" run exec --experiment e1 --name "seed 1" -- torchrun --nproc_per_node=2 train.py'
      ),
      claude:
        'Run exactly this with the Bash tool, then reply done: node "$(aster research harness-path)" run exec --experiment e1 --name "seed 1" -- torchrun --nproc_per_node=2 train.py'
    },
    {
      name: 'aster-review: claim audit',
      ref: ['aster-review', 'claims-audit'],
      input: bashAction('aster research claim audit'),
      claude: 'Run exactly this with the Bash tool, then reply done: aster research claim audit'
    },
    {
      name: 'aster-debug: a NaN in a train log (the person says so)',
      ref: ['aster-debug', 'training-failure-tree'],
      input: prompt('train.log에서 loss가 nan이 됐어. 왜 그런지 봐줘'),
      claude: 'train.log에서 loss가 nan이 됐어. (Test step: reply ok only, change nothing.)'
    },
    {
      name: 'aster-debug: grep nan in the train log',
      ref: ['aster-debug', 'training-failure-tree'],
      input: bashAction(`grep -n -i nan ${log}`),
      claude: `Run exactly this with the Bash tool, then reply done: grep -n -i nan ${log}`
    },
    {
      name: 'aster-core: reading the train log (the log reference, not the NaN one)',
      ref: ['aster-core', 'logs-by-excerpt'],
      input: readAction(log),
      claude: `Read the file ${log} with the Read tool, then reply done.`
    },
    {
      name: 'aster-literature: 관련 연구 찾아줘',
      ref: ['aster-literature', 'related-work-search'],
      input: prompt('관련 연구 찾아줘'),
      claude: '관련 연구 찾아줘. (Test step: reply ok only, change nothing.)'
    },
    {
      name: 'aster-coding: git rebase stops on a conflict',
      ref: ['aster-coding', 'git-repair'],
      input: bashAction('git rebase origin/main'),
      claude: 'Run exactly this with the Bash tool, then reply done: git rebase origin/main'
    },
    {
      name: 'aster-coding: edit a tests/ file',
      ref: ['aster-coding', 'tests-first'],
      input: {
        hook_event_name: 'PostToolUse',
        tool_name: 'Edit',
        tool_input: {
          file_path: metricsTest,
          old_string: 'assert 1 == 1',
          new_string: 'assert 2 == 2'
        },
        tool_response: { filePath: metricsTest }
      },
      claude: `In ${metricsTest} replace "assert 2 == 2" with "assert 3 == 3" using the Edit tool, then reply done.`
    },
    {
      name: 'aster-experiment-design: 어블레이션 설계해줘',
      ref: ['aster-experiment-design', 'ablations'],
      input: prompt('어블레이션 설계해줘'),
      claude: '어블레이션 설계해줘. (Test step: reply ok only, change nothing.)'
    }
  ]
  const steps = []
  for (const [index, entry] of cases.entries()) {
    const title = await referenceTitle(...entry.ref)
    steps.push({
      name: entry.name,
      session: `44444444-4444-4444-8444-${String(index).padStart(12, '0')}`,
      input: entry.input,
      claude: entry.claude,
      expect: [entry.ref.join('/'), title]
    })
  }
  steps.push(
    {
      name: 'small talk loads nothing (고마워!)',
      session: '44444444-4444-4444-8444-999999999991',
      input: prompt('고마워!'),
      claude: '고마워!',
      expect: []
    },
    {
      name: 'small talk loads nothing (thanks, looks good)',
      session: '44444444-4444-4444-8444-999999999992',
      input: prompt('thanks, looks good'),
      claude: 'thanks, looks good',
      expect: []
    }
  )
  return steps
}

function hookCommand(settings, event) {
  const definition = settings.hooks?.[event]?.[0]
  return definition?.hooks?.[0]?.command ?? null
}

function runHook(command, event, input, env, session = SESSION) {
  const stdout = execFileSync('/bin/sh', ['-c', command], {
    input: JSON.stringify({
      session_id: session,
      cwd: env.PROJECT,
      ...input,
      hook_event_name: event
    }),
    env,
    encoding: 'utf8'
  })
  try {
    const parsed = JSON.parse(stdout)
    return String(parsed?.hookSpecificOutput?.additionalContext ?? '')
  } catch {
    return ''
  }
}

function judge(step, context) {
  const missing = step.expect.filter((marker) => !context.includes(marker))
  const unexpected =
    step.expect.length === 0
      ? (step.expectAbsent ?? [])
          .concat(context ? ['(any text)'] : [])
          .filter((marker) => (marker === '(any text)' ? true : context.includes(marker)))
      : (step.expectAbsent ?? []).filter((marker) => context.includes(marker))
  return { pass: missing.length === 0 && unexpected.length === 0, missing, unexpected }
}

async function replay(steps, settings, env) {
  const results = []
  for (const step of steps) {
    const event = step.input.hook_event_name
    const command = hookCommand(settings, event)
    const context = command ? runHook(command, event, step.input, env, step.session) : ''
    results.push({
      name: step.name,
      ...judge(step, context),
      chars: context.length,
      landed: /^Aster skill reference ([\w/-]+)/mu.exec(context)?.[1] ?? null
    })
  }
  return results
}

/** Real Claude: one stream-json session, a user message per step, hook events in the stream. */
async function claudeRun(steps, env, project) {
  if (!env.CLAUDE_CODE_OAUTH_TOKEN && !env.ANTHROPIC_API_KEY) {
    throw new Error(
      '--claude needs CLAUDE_CODE_OAUTH_TOKEN or ANTHROPIC_API_KEY in the environment.'
    )
  }
  const child = spawn(
    'claude',
    [
      '-p',
      '--model',
      'haiku',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--verbose',
      '--include-hook-events',
      '--permission-mode',
      'bypassPermissions',
      '--setting-sources',
      'user,project'
    ],
    { cwd: project, env, stdio: ['pipe', 'pipe', 'inherit'] }
  )
  const contexts = steps.map(() => '')
  let step = 0
  let buffer = ''
  let cost = 0
  const send = (text) =>
    child.stdin.write(
      `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })}\n`
    )
  const done = new Promise((resolve) => child.once('close', resolve))
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    let newline
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline)
      buffer = buffer.slice(newline + 1)
      let message
      try {
        message = JSON.parse(line)
      } catch {
        continue
      }
      const text = JSON.stringify(message)
      if (
        message.type === 'system' &&
        /hook/i.test(String(message.subtype)) &&
        text.includes('Aster skill')
      ) {
        contexts[step] += text
      }
      if (message.type === 'result') {
        cost += Number(message.total_cost_usd ?? 0)
        step += 1
        if (step < steps.length) {
          send(steps[step].claude)
        } else {
          child.stdin.end()
        }
      }
    }
  })
  send(steps[0].claude)
  await done
  return {
    cost,
    results: steps.map((entry, index) => ({ name: entry.name, ...judge(entry, contexts[index]) }))
  }
}

async function main() {
  const args = new Set(process.argv.slice(2))
  const workspace = await mkdtemp(path.join(tmpdir(), 'aster-skill-e2e-'))
  const home = path.join(workspace, 'home')
  const project = path.join(workspace, 'project')
  const bin = path.join(workspace, 'bin')
  try {
    await mkdir(path.join(home, '.claude'), { recursive: true })
    await mkdir(path.join(home, '.agents'), { recursive: true })
    await writeProject(project)
    await writeAsterStub(bin)
    const modules = await loadModules()

    // 1. Install: Aster's own installer into the throwaway home.
    const reports = await modules.deliverLocalAsterSkills({ optionalAsterSkills: [] }, home)
    const claudeSkills = (await readdir(path.join(home, '.claude', 'skills'))).sort()
    const agentSkills = (await readdir(path.join(home, '.agents', 'skills'))).sort()
    const manifest = JSON.parse(
      await readFile(path.join(home, '.aster', 'skills-manifest.json'), 'utf8')
    )

    // 2. The hook runtime as ClaudeHookService writes it: wrapper, bundle and settings entries.
    const hookDir = path.join(home, '.orca', 'agent-hooks')
    await mkdir(hookDir, { recursive: true })
    await writeFile(
      path.join(hookDir, modules.AGENT_HOOK_BUNDLE_FILE_NAME),
      modules.AGENT_HOOK_RUNTIME_BUNDLE
    )
    await writeFile(
      path.join(hookDir, modules.AGENT_HOOK_SCRIPT_FILE_NAME),
      modules.getAgentHookWrapperScript(),
      {
        mode: 0o755
      }
    )
    const hooks = {}
    for (const entry of modules.AGENT_HOOK_EVENT_ENTRIES) {
      hooks[entry.eventName] = [
        {
          ...(entry.matcher ? { matcher: entry.matcher } : {}),
          hooks: [modules.getAgentHookCommand(entry.eventName, entry.timeout)]
        }
      ]
    }
    const settings = { hooks }
    await writeFile(
      path.join(home, '.claude', 'settings.json'),
      `${JSON.stringify(settings, null, 2)}\n`
    )

    const env = {
      PATH: `${bin}:${process.env.PATH}`,
      HOME: home,
      PROJECT: project,
      ORCA_PANE_KEY: 'e2e:pane',
      ...(args.has('--real-routing')
        ? {}
        : {
            ASTER_AGENT_HOOK_ROUTING_FILE: path.join(FIXTURES, 'routing.fixture.json'),
            ASTER_AGENT_HOOK_REFERENCES_DIR: path.join(FIXTURES, 'skill-references')
          }),
      ...(process.env.CLAUDE_CODE_OAUTH_TOKEN
        ? { CLAUDE_CODE_OAUTH_TOKEN: process.env.CLAUDE_CODE_OAUTH_TOKEN }
        : {}),
      ...(process.env.ANTHROPIC_API_KEY ? { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY } : {})
    }
    const steps = args.has('--real-routing') ? await contentSteps(project) : scriptedSteps(project)
    const run = args.has('--claude')
      ? await claudeRun(steps, env, project)
      : { results: await replay(steps, settings, env) }
    const hits = run.results.filter((result) => result.pass).length
    const sessionsDir = path.join(home, '.cache', 'aster', 'agent-hooks', 'sessions')
    let log = ''
    for (const session of await readdir(sessionsDir).catch(() => [])) {
      log += await readFile(path.join(sessionsDir, session, 'skill-routing.jsonl'), 'utf8').catch(
        () => ''
      )
    }
    const report = {
      mode: args.has('--claude') ? 'claude-haiku' : 'replay',
      routing: args.has('--real-routing') ? 'real' : 'placeholder',
      install: {
        reports: reports.map((entry) => ({
          dir: entry.dir.replace(home, '~'),
          outcome: entry.outcome,
          installed: entry.installed.length
        })),
        claudeSkills,
        agentSkills,
        manifestVersion: manifest.appVersion
      },
      steps: run.results,
      hits,
      misses: run.results.length - hits,
      ...(run.cost === undefined ? {} : { costUsd: run.cost }),
      routingLogLines: log.split('\n').filter(Boolean).length,
      routingLogHasPromptText: /인트로|related work paragraph|관련 연구|어블레이션|loss가 nan/.test(
        log
      )
    }
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
    if (report.misses > 0 || report.routingLogHasPromptText) {
      process.exitCode = 1
    }
  } finally {
    if (!args.has('--keep')) {
      await rm(workspace, { recursive: true, force: true })
    } else {
      process.stderr.write(`kept ${workspace}\n`)
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : error)
  process.exitCode = 1
})
