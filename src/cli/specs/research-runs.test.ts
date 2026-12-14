import { describe, expect, it } from 'vitest'
import { normalizeCommandPositionals, parseArgs, specPaths, validateCommandAndFlags } from '../args'
import { HANDLER_COMMAND_KEYS } from '../dispatch'
import { formatCommandHelp } from '../help'
import { withSubmitWatchCommand } from '../handlers/research-gpu'
import { buildResearchSubmitWatchCommand } from '../../shared/research/research-slurm-actions'
import { CLI_NAME } from '../../shared/product-brand'
import { RESEARCH_GPU_COMMAND_SPECS } from './research-gpu'
import { RESEARCH_RUN_COMMAND_SPECS, RESEARCH_WATCH_END_TURN_NOTE } from './research-runs'

const SPECS = [...RESEARCH_RUN_COMMAND_SPECS, ...RESEARCH_GPU_COMMAND_SPECS]

function parse(argv: string[]) {
  const parsed = normalizeCommandPositionals(
    SPECS,
    parseArgs(argv, SPECS.flatMap(specPaths), SPECS)
  )
  validateCommandAndFlags(SPECS, parsed)
  return parsed
}

describe('research watch command specs', () => {
  it('takes a plain SLURM job with its host and repeatable conditions', () => {
    const parsed = parse([
      'research',
      'watch',
      '--job',
      '4242',
      '--server',
      'my-cluster',
      '--on',
      'failed,stall:30',
      '--on',
      'log:CUDA out of memory',
      '--json'
    ])
    expect(parsed.commandPath).toEqual(['research', 'watch'])
    expect(parsed.flags.get('job')).toBe('4242')
    expect(parsed.flags.get('server')).toBe('my-cluster')
    expect(HANDLER_COMMAND_KEYS.has('research watch')).toBe(true)
  })

  it('filters the list by job', () => {
    const parsed = parse(['research', 'watch', 'list', '--job', '4242', '--all'])
    expect(parsed.commandPath).toEqual(['research', 'watch', 'list'])
    expect(parsed.flags.get('job')).toBe('4242')
  })

  it('takes several targets as a sweep, and a wake by id or for all', () => {
    const sweep = parse(['research', 'watch', '--job', '4242,4243,4244', '--on', 'all-exit'])
    expect(sweep.flags.get('job')).toBe('4242,4243,4244')
    const runs = parse(['research', 'watch', '--run', 'a/b,a/c', '--on', 'any-failed,all-exit'])
    expect(runs.flags.get('run')).toBe('a/b,a/c')
    const wake = parse(['research', 'watch', 'wake', 'w-1a2b3c4d5e'])
    expect(wake.commandPath).toEqual(['research', 'watch', 'wake'])
    expect(wake.flags.get('id')).toBe('w-1a2b3c4d5e')
    expect(parse(['research', 'watch', 'wake', '--all']).flags.get('all')).toBe(true)
    expect(HANDLER_COMMAND_KEYS.has('research watch wake')).toBe(true)
  })

  it('explains sweeps, batching and the wake in the watch help', () => {
    const watch = RESEARCH_RUN_COMMAND_SPECS.find(
      (spec) => spec.path.join(' ') === 'research watch'
    )
    const help = formatCommandHelp(watch!)
    expect(help).toContain('is a sweep: one watch per target, ONE wake-up for the set')
    expect(help).toContain('research watch wake')
    expect(help).toContain('research wait')
    const wake = RESEARCH_RUN_COMMAND_SPECS.find(
      (spec) => spec.path.join(' ') === 'research watch wake'
    )
    expect(formatCommandHelp(wake!)).toContain('held')
  })

  it('tells the agent to end its turn instead of polling', () => {
    const watch = RESEARCH_RUN_COMMAND_SPECS.find(
      (spec) => spec.path.join(' ') === 'research watch'
    )
    const help = formatCommandHelp(watch!)
    expect(help).toContain(RESEARCH_WATCH_END_TURN_NOTE)
    expect(RESEARCH_WATCH_END_TURN_NOTE).toBe(
      'Create the watch, then end your turn. Aster wakes you with the result. Do not start heartbeat or sleep loops.'
    )
    expect(help).toContain(
      '`# aster: allow-wait` is only for a one-off check while debugging, never for waiting.'
    )
    expect(help).toContain(
      `If you are woken by "watch delivery failed" or the user says nothing happened, check \`${CLI_NAME} research watch list\` and the job state once, then continue.`
    )
    expect(help).toContain(`${CLI_NAME} research watch --job 123456 --on exit`)
    expect(help).toContain('started (left PENDING)')
  })
})

describe('gpu submit follow-up watch', () => {
  const submitted = {
    ok: true,
    jobId: '4242',
    estimate: null,
    held: false,
    message: 'Submitted batch job 4242'
  }

  it('names a job watch on the submit host, or a Run watch for a linked Run', () => {
    expect(
      buildResearchSubmitWatchCommand({
        cliName: 'aster',
        jobId: '4242',
        server: 'my cluster',
        linkedRun: null
      })
    ).toBe("aster research watch --job 4242 --server 'my cluster' --on exit")
    expect(
      buildResearchSubmitWatchCommand({
        cliName: 'aster',
        jobId: '4242',
        server: null,
        linkedRun: 'lora-r16/seed-42'
      })
    ).toBe('aster research watch --run lora-r16/seed-42 --on exit')
  })

  it('fills the hint in from the flags when the runtime predates it', () => {
    expect(withSubmitWatchCommand(submitted, 'my-cluster').watchCommand).toBe(
      `${CLI_NAME} research watch --job 4242 --server my-cluster --on exit`
    )
    expect(withSubmitWatchCommand(submitted, 'local').watchCommand).toBe(
      `${CLI_NAME} research watch --job 4242 --on exit`
    )
    const fromRuntime = { ...submitted, watchCommand: 'from runtime' }
    expect(withSubmitWatchCommand(fromRuntime, 'x').watchCommand).toBe('from runtime')
    expect(withSubmitWatchCommand({ ...submitted, jobId: null }, 'x').watchCommand).toBeUndefined()
    expect(withSubmitWatchCommand({ ...submitted, ok: false }, 'x').watchCommand).toBeUndefined()
  })

  it('documents the hint on gpu submit', () => {
    const submit = RESEARCH_GPU_COMMAND_SPECS.find((spec) => spec.path.join(' ') === 'gpu submit')
    expect(formatCommandHelp(submit!)).toContain('watchCommand')
    expect(formatCommandHelp(submit!)).toContain(RESEARCH_WATCH_END_TURN_NOTE)
  })
})
