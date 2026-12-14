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

/** Runs the shipped script the way Claude does: hook JSON on stdin, the session's env. */
function guard(
  command: string,
  options: { session?: string; env?: Record<string, string>; stdin?: string } = {}
): Decision {
  const stdin =
    options.stdin ??
    JSON.stringify({
      session_id: options.session ?? 's1',
      transcript_path: '/home/me/.claude/projects/p/s1.jsonl',
      cwd: '/data/me/watch-tower',
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command, description: 'Check on the training job' }
    })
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
    expect(reason).toContain('`aster research watch --job 4242 --on exit`')
    expect(reason).toContain('`aster research watch --run <exp>/<run> --on exit`')
    expect(reason).toContain(
      'then end your turn. Aster wakes you with the result. Do not start heartbeat or sleep loops.'
    )
    expect(reason).not.toContain(CLAUDE_POLL_GUARD_ESCAPE)
    expect(reason.length).toBeLessThan(400)
  })

  it('denies the third status check of a session within ten minutes, and only that session', () => {
    expect(decisionOf('squeue -u me')).toBe('allow')
    expect(decisionOf('sacct -j 4242')).toBe('allow')
    const third = guard('scontrol show job 4242')
    expect(third).toMatchObject({ decision: 'deny' })
    expect(third.decision === 'deny' && third.reason).toContain('3rd job/log status check')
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
