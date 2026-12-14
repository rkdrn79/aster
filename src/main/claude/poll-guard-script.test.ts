import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { CLAUDE_POLL_GUARD_ESCAPE, getClaudePollGuardScript } from './poll-guard-script'

const dir = mkdtempSync(join(tmpdir(), 'aster-poll-guard-'))
const script = join(dir, 'claude-poll-guard.sh')
writeFileSync(script, getClaudePollGuardScript('aster'))
const state = join(dir, 'state.tsv')

afterAll(() => rmSync(dir, { recursive: true, force: true }))

type Decision = { decision: 'allow' } | { decision: 'deny'; reason: string }

const hookOutputSchema = z.strictObject({
  hookSpecificOutput: z
    .strictObject({
      hookEventName: z.literal('PreToolUse'),
      permissionDecision: z.literal('deny'),
      permissionDecisionReason: z.string().min(1)
    })
    .optional()
})

type GuardOptions = {
  session?: string
  env?: Record<string, string>
  stdin?: string
  /** Bash `run_in_background`, as Claude sends it in tool_input. */
  background?: boolean | 'true'
}

function hookPayload(
  toolName: string,
  toolInput: Record<string, unknown>,
  session: string | undefined
): string {
  return JSON.stringify({
    session_id: session ?? 's1',
    transcript_path: '/home/me/.claude/projects/p/s1.jsonl',
    cwd: '/data/me/watch-tower',
    hook_event_name: 'PreToolUse',
    tool_name: toolName,
    tool_input: toolInput
  })
}

/** Runs the shipped script the way Claude does: hook JSON on stdin, the session's env. */
function guard(command: string, options: GuardOptions = {}): Decision {
  const stdin =
    options.stdin ??
    hookPayload(
      'Bash',
      {
        command,
        description: 'Check on the training job',
        ...(options.background === undefined ? {} : { run_in_background: options.background })
      },
      options.session
    )
  return runGuard(stdin, options)
}

/** A non-Bash tool call: BashOutput, TaskOutput, Read. */
function guardTool(
  toolName: string,
  toolInput: Record<string, unknown>,
  options: GuardOptions = {}
): Decision {
  return runGuard(hookPayload(toolName, toolInput, options.session), options)
}

function runGuard(stdin: string, options: GuardOptions): Decision {
  const result = spawnSync('/bin/sh', [script], {
    input: stdin,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      HOME: dir,
      ORCA_PANE_KEY: 'tab-1:leaf-1',
      ASTER_POLL_GUARD_STATE: state,
      ...options.env
    }
  })
  expect(result.status).toBe(0)
  const hook = hookOutputSchema.parse(JSON.parse(result.stdout)).hookSpecificOutput
  if (!hook) {
    return { decision: 'allow' }
  }
  return { decision: 'deny', reason: hook.permissionDecisionReason }
}

const decisionOf = (command: string): 'allow' | 'deny' => guard(command).decision

// Why POSIX only: the guard is sh plus awk, and Windows installs skip it.
describe.skipIf(process.platform === 'win32')('Claude poll guard', () => {
  beforeEach(() => rmSync(state, { force: true }))

  it.each([
    ['sleep 120', 'deny'],
    ['sleep 60', 'deny'],
    ['sleep 59', 'allow'],
    ['sleep 2m', 'deny'],
    ['sleep 0.5h', 'deny'],
    ['sleep infinity', 'deny'],
    ['sleep 30 && sleep 40', 'deny'],
    ['/bin/sleep 600', 'deny'],
    ['ssh my-cluster "sleep 900; squeue -u me"', 'deny'],
    ['while true; do squeue -u me; sleep 30; done', 'deny'],
    ['until [ -f done.txt ]; do sleep 5; done', 'deny'],
    ['for i in $(seq 1 20); do nvidia-smi; sleep 10; done', 'deny'],
    ['for f in a b; do echo "$f"; done', 'allow'],
    ['watch -n 30 squeue -u me', 'deny'],
    ['tail -f logs/train.log', 'deny'],
    ['tail -F slurm-4242.out', 'deny'],
    ['tail -n 20 -f train.log', 'deny'],
    ['tail --follow=name train.log', 'deny'],
    ['timeout 60 tail -f train.log', 'allow'],
    ['tail -n 50 train.log', 'allow'],
    ['npm run watch', 'allow'],
    ['pnpm vitest --watch=false', 'allow'],
    ['git log --oneline | tail -n 5', 'allow'],
    ["git commit -m 'stop sleep 120 polling'", 'allow'],
    ["python -c 'import time; time.sleep(300)'", 'allow'],
    [
      "cat > job.sbatch <<'EOF'\n#!/bin/bash\nsleep 300\nwhile true; do sleep 1; done\nEOF\nsbatch job.sbatch",
      'allow'
    ],
    [`sleep 900 ${CLAUDE_POLL_GUARD_ESCAPE}`, 'allow']
  ] as const)('%s -> %s', (command, expected) => {
    expect(decisionOf(command)).toBe(expected)
  })

  it('says what to run instead, with the job id when the command names one', () => {
    const denied = guard('sacct -j 4242 && sleep 300')
    expect(denied.decision).toBe('deny')
    const reason = denied.decision === 'deny' ? denied.reason : ''
    // Up to ~25 minutes: wait in the background, Claude wakes the agent once.
    expect(reason).toContain('`aster research wait --job 4242`')
    expect(reason).toContain('with run_in_background true and end your turn')
    expect(reason).toContain('Claude wakes you once when it ends')
    // Longer or unknown: a watch, Aster wakes the agent.
    expect(reason).toContain('`aster research watch --job 4242 --on exit`')
    expect(reason).toContain('`aster research watch --run <exp>/<run> --on exit`')
    expect(reason).toContain(
      'then end your turn. Aster wakes you with the result. Do not start heartbeat or sleep loops.'
    )
    expect(reason).not.toContain(CLAUDE_POLL_GUARD_ESCAPE)
    expect(reason.length).toBeLessThan(700)
    // Without a job id in the command the placeholder stays.
    const bare = guard('sleep 900')
    expect(bare.decision === 'deny' && bare.reason).toContain(
      '`aster research wait --job <job-id>`'
    )
  })

  it('denies the third status check of a session within ten minutes, and only that session', () => {
    expect(decisionOf('squeue -u me')).toBe('allow')
    expect(decisionOf('sacct -j 4242')).toBe('allow')
    const third = guard('scontrol show job 4242')
    expect(third).toMatchObject({ decision: 'deny' })
    expect(third.decision === 'deny' && third.reason).toContain('3rd job/log status check')
    expect(third.decision === 'deny' && third.reason).toContain('`aster research wait --job 4242`')
    expect(third.decision === 'deny' && third.reason).toContain(
      '`aster research watch --job 4242 --on exit`'
    )
    expect(third.decision === 'deny' && third.reason).toContain(
      `${CLAUDE_POLL_GUARD_ESCAPE} is only for a one-off check while debugging, never for waiting.`
    )
    expect(third.decision === 'deny' && third.reason).toContain(
      'check `aster research watch list` and the job state once, then continue.'
    )
    expect(decisionOf('tail -n 30 logs/train.log')).toBe('deny')
    expect(decisionOf('nvidia-smi')).toBe('deny')
    expect(guard('squeue -u me', { session: 's2' }).decision).toBe('allow')
    expect(decisionOf(`squeue -u me ${CLAUDE_POLL_GUARD_ESCAPE}`)).toBe('allow')
    // Plain commands are not status checks.
    expect(decisionOf('ls outputs/')).toBe('allow')
  })

  it('forgets checks older than ten minutes', () => {
    const old = Math.floor(Date.now() / 1000) - 601
    writeFileSync(state, `s1\t${old}\ns1\t${old}\nother\t${old}\n`)
    expect(decisionOf('squeue -u me')).toBe('allow')
    expect(readFileSync(state, 'utf8').trim().split('\n')).toHaveLength(1)
  })

  describe('background Bash calls', () => {
    it.each([
      'sleep 900',
      'sleep infinity',
      'while true; do squeue -u me; sleep 30; done',
      'until [ -f done.txt ]; do sleep 5; done',
      'tail -f logs/train.log',
      'tail -F slurm-4242.out',
      'watch -n 30 squeue -u me',
      'for i in $(seq 1 20); do nvidia-smi; sleep 10; done'
    ])('allows %s, which nobody reads until it ends', (command) => {
      expect(guard(command, { background: true }).decision).toBe('allow')
      expect(guard(command, { background: 'true' }).decision).toBe('allow')
      // The same command in the foreground is still waiting by polling.
      expect(guard(command).decision).toBe('deny')
    })

    it('does not count background status commands toward the third-check limit', () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(guard('squeue -u me; sacct -j 4242', { background: true }).decision).toBe('allow')
      }
      // Nothing was recorded, so the foreground checks start from zero.
      expect(decisionOf('squeue -u me')).toBe('allow')
      expect(decisionOf('sacct -j 4242')).toBe('allow')
      expect(decisionOf('scontrol show job 4242')).toBe('deny')
    })

    it('treats run_in_background:false as the foreground', () => {
      expect(guard('sleep 900', { background: false }).decision).toBe('deny')
    })

    it('ignores a run_in_background lookalike inside the command text', () => {
      const lookalike = 'echo "\\"run_in_background\\": true"; sleep 900'
      expect(guard(lookalike).decision).toBe('deny')
      expect(guard('sleep 900 # "run_in_background": true').decision).toBe('deny')
    })
  })

  describe('aster research wait', () => {
    it.each([
      'aster research wait --job 4242',
      'aster research wait --job 4242,4243 --all --timeout 20m',
      'aster research wait --run lora-r16/seed-42 --any --server my-cluster',
      '/usr/local/bin/aster research wait --job 4242',
      'ASTER_X=1 aster research wait --job 4242 --json',
      'timeout 1500 aster research wait --job 4242'
    ])('allows %s', (command) => {
      expect(guard(command).decision).toBe('allow')
      expect(guard(command, { background: true }).decision).toBe('allow')
    })

    it('allows it chained with other commands in the same call, and never counts them', () => {
      expect(guard('squeue -u me && aster research wait --job 4242').decision).toBe('allow')
      expect(guard('aster research wait --job 4242; sacct -j 4242').decision).toBe('allow')
      expect(guard('sleep 300; aster research wait --job 4242').decision).toBe('allow')
      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect(guard('sacct -j 4242 && aster research wait --job 4242').decision).toBe('allow')
      }
      expect(decisionOf('squeue -u me')).toBe('allow')
      expect(decisionOf('sacct -j 4242')).toBe('allow')
    })

    it('does not treat another aster command or a lookalike as a wait', () => {
      expect(guard('aster research watch --job 4242 --on exit').decision).toBe('allow')
      expect(guard('echo aster research wait; sleep 900').decision).toBe('deny')
      expect(guard('sleep 900 && aster research status --run a/b').decision).toBe('deny')
    })
  })

  describe('background task status reads', () => {
    const TASK_FILE = '/tmp/claude-501/-data-me-watch-tower/s1/tasks/b4f9k2x.output'
    const OTHER_FILE = '/tmp/claude-501/-data-me-watch-tower/s1/tasks/c7d1m8q.output'
    const reads: [string, (key: 'one' | 'two', options?: GuardOptions) => Decision][] = [
      [
        'BashOutput',
        (key, options) =>
          guardTool('BashOutput', { bash_id: key === 'one' ? 'bash_1' : 'bash_2' }, options)
      ],
      [
        'TaskOutput',
        (key, options) =>
          guardTool(
            'TaskOutput',
            { task_id: key === 'one' ? 'b4f9k2x' : 'c7d1m8q', block: false },
            options
          )
      ],
      [
        'Read of the .output file',
        (key, options) =>
          guardTool('Read', { file_path: key === 'one' ? TASK_FILE : OTHER_FILE }, options)
      ],
      [
        'foreground tail of the .output file',
        (key, options) => guard(`tail -n 40 ${key === 'one' ? TASK_FILE : OTHER_FILE}`, options)
      ],
      [
        'foreground cat of the .output file',
        (key, options) => guard(`cat ${key === 'one' ? TASK_FILE : OTHER_FILE}`, options)
      ]
    ]

    it.each(reads)('denies the third %s of one task within ten minutes', (_name, read) => {
      expect(read('one').decision).toBe('allow')
      expect(read('one').decision).toBe('allow')
      const third = read('one')
      expect(third.decision).toBe('deny')
      const reason = third.decision === 'deny' ? third.reason : ''
      expect(reason).toContain('3rd read of this background task within 10 min')
      expect(reason).toContain('Wait for its completion notification')
      expect(reason).toContain('end your turn, and Claude wakes you when the task finishes')
      expect(reason.length).toBeLessThan(400)
      // Another task and another session have their own counts.
      expect(read('two').decision).toBe('allow')
      expect(read('one', { session: 's2' }).decision).toBe('allow')
    })

    it('counts the tools together for one task', () => {
      expect(guardTool('BashOutput', { bash_id: 'b4f9k2x' }).decision).toBe('allow')
      expect(guardTool('Read', { file_path: TASK_FILE }).decision).toBe('allow')
      expect(guard(`tail -n 5 ${TASK_FILE}`).decision).toBe('deny')
    })

    it('keeps job status checks and task reads apart', () => {
      expect(decisionOf('squeue -u me')).toBe('allow')
      expect(decisionOf('sacct -j 4242')).toBe('allow')
      expect(guardTool('Read', { file_path: TASK_FILE }).decision).toBe('allow')
      expect(guardTool('Read', { file_path: TASK_FILE }).decision).toBe('allow')
      expect(decisionOf('scontrol show job 4242')).toBe('deny')
      expect(guardTool('Read', { file_path: TASK_FILE }).decision).toBe('deny')
    })

    it('forgets reads older than ten minutes', () => {
      const old = Math.floor(Date.now() / 1000) - 601
      writeFileSync(state, `s1\t${old}\tb4f9k2x\ns1\t${old}\tb4f9k2x\n`)
      expect(guardTool('Read', { file_path: TASK_FILE }).decision).toBe('allow')
      expect(readFileSync(state, 'utf8').trim().split('\n')).toHaveLength(1)
    })

    it('reads old two-column state lines as job status checks', () => {
      const recent = Math.floor(Date.now() / 1000) - 30
      writeFileSync(state, `s1\t${recent}\ns1\t${recent}\n`)
      expect(decisionOf('squeue -u me')).toBe('deny')
      expect(guardTool('Read', { file_path: TASK_FILE }).decision).toBe('allow')
    })

    it('never counts reads of ordinary files, KillShell or a tail of a log', () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          guardTool('Read', { file_path: '/data/me/watch-tower/src/watch/tail.ts' }).decision
        ).toBe('allow')
        expect(guardTool('Read', { file_path: '/data/me/results/run.output' }).decision).toBe(
          'allow'
        )
        expect(guardTool('KillShell', { shell_id: 'bash_1' }).decision).toBe('allow')
        expect(guardTool('Grep', { pattern: 'sleep' }).decision).toBe('allow')
      }
    })

    it('still blocks a foreground tail -f of the task file as a wait', () => {
      expect(guard(`tail -f ${TASK_FILE}`).decision).toBe('deny')
      expect(guard(`tail -f ${TASK_FILE}`, { background: true }).decision).toBe('allow')
    })

    it('lets the escape comment through for a Bash read', () => {
      expect(guard(`cat ${TASK_FILE}`).decision).toBe('allow')
      expect(guard(`cat ${TASK_FILE}`).decision).toBe('allow')
      expect(guard(`cat ${TASK_FILE} ${CLAUDE_POLL_GUARD_ESCAPE}`).decision).toBe('allow')
      expect(guard(`cat ${TASK_FILE}`).decision).toBe('deny')
    })

    it('stays out of other sessions, and when the guard is off', () => {
      const noAster = { ORCA_PANE_KEY: '' }
      for (let attempt = 0; attempt < 4; attempt += 1) {
        expect(guardTool('Read', { file_path: TASK_FILE }, { env: noAster }).decision).toBe('allow')
        expect(
          guardTool('Read', { file_path: TASK_FILE }, { env: { ASTER_POLL_GUARD: '0' } }).decision
        ).toBe('allow')
      }
    })

    it('fails open on a task read it cannot attribute', () => {
      expect(runGuard('{"tool_name":"BashOutput"', {}).decision).toBe('allow')
      expect(runGuard('BashOutput TaskOutput /tasks/x.output', {}).decision).toBe('allow')
      expect(runGuard('', {}).decision).toBe('allow')
      for (let attempt = 0; attempt < 4; attempt += 1) {
        // No session id: nothing to count against.
        expect(
          runGuard(JSON.stringify({ tool_name: 'Read', tool_input: { file_path: TASK_FILE } }), {})
            .decision
        ).toBe('allow')
      }
      expect(
        guardTool(
          'Read',
          { file_path: TASK_FILE },
          { env: { ASTER_POLL_GUARD_STATE: '/proc/nonexistent/x/state' } }
        ).decision
      ).toBe('allow')
    })
  })

  it('stays out of sessions Aster did not launch and when the user turned it off', () => {
    const noAster = { ORCA_PANE_KEY: '' }
    expect(guard('sleep 600', { env: noAster }).decision).toBe('allow')
    expect(guard('sleep 600', { env: { ASTER_POLL_GUARD: '0' } }).decision).toBe('allow')
    expect(guard('sleep 600', { env: { ASTER_POLL_GUARD: '1' } }).decision).toBe('deny')
    // A structured chat has no pane key, only its session id.
    expect(
      guard('sleep 600', { env: { ...noAster, ORCA_AGENT_SESSION_ID: 'session-1' } }).decision
    ).toBe('deny')
  })

  it('fails open on input it cannot read', () => {
    expect(guard('', { stdin: 'not json at all, sleep 600' }).decision).toBe('allow')
    expect(guard('', { stdin: '' }).decision).toBe('allow')
    expect(
      guard('sleep 600', { env: { ASTER_POLL_GUARD_STATE: '/proc/nonexistent/x/state' } }).decision
    ).toBe('deny')
    expect(
      guard('squeue', { env: { ASTER_POLL_GUARD_STATE: '/proc/nonexistent/x/state' } }).decision
    ).toBe('allow')
  })
})
