import { describe, expect, it } from 'vitest'
import {
  buildSlurmJobLogCommand,
  buildSlurmLogTailCommand,
  checkSlurmLogPath,
  parseSlurmJobLogOutput,
  researchSlurmJobLogParamsSchema
} from './research-slurm-job-log'

const SCONTROL = `JobId=481516 JobName=cand-seed3
   UserId=me(1000) GroupId=lab(100) MCS_label=N/A
   JobState=RUNNING Reason=None Dependency=(null)
   WorkDir=/home/me/denoisers
   StdErr=/home/me/denoisers/logs/cand-seed3-481516.err
   StdIn=/dev/null
   StdOut=/home/me/denoisers/logs/cand-seed3-481516.out
   Power=

@@HOME=/home/me
`

describe('reading a job log path', () => {
  it('asks scontrol read-only and appends $HOME in the same call', () => {
    const command = buildSlurmJobLogCommand('481516')
    expect(command).toContain("scontrol show job '481516'")
    expect(command).toContain('"$HOME"')
    expect(command).not.toMatch(/scancel|sbatch|release|hold|update/)
  })

  it('takes StdOut, not StdErr, and the login home', () => {
    expect(parseSlurmJobLogOutput(SCONTROL)).toEqual({
      ok: true,
      path: '/home/me/denoisers/logs/cand-seed3-481516.out',
      home: '/home/me'
    })
  })

  it('keeps a path with spaces whole', () => {
    expect(parseSlurmJobLogOutput('   StdOut=/home/me/my runs/a.out\n@@HOME=/home/me\n')).toEqual({
      ok: true,
      path: '/home/me/my runs/a.out',
      home: '/home/me'
    })
  })

  it("reports the scheduler's own words when there is no StdOut", () => {
    expect(
      parseSlurmJobLogOutput('slurm_load_jobs error: Invalid job id specified\n\n@@HOME=/home/me\n')
    ).toEqual({ ok: false, message: 'slurm_load_jobs error: Invalid job id specified' })
    expect(parseSlurmJobLogOutput('')).toMatchObject({ ok: false })
  })

  it('accepts only real job ids in the request', () => {
    expect(
      researchSlurmJobLogParamsSchema.safeParse({ targetId: 'vip', jobId: '12_3' }).success
    ).toBe(true)
    expect(
      researchSlurmJobLogParamsSchema.safeParse({ targetId: 'vip', jobId: '1; rm -rf ~' }).success
    ).toBe(false)
  })
})

describe('checkSlurmLogPath', () => {
  const allowed = { home: '/home/me', folders: ['/data/lab/denoisers', '/scratch/me/'] }

  it('allows a file under the home or a project folder', () => {
    expect(checkSlurmLogPath('/home/me/logs/a.out', allowed)).toEqual({
      ok: true,
      path: '/home/me/logs/a.out'
    })
    expect(checkSlurmLogPath('/data/lab/denoisers/out/a.out', allowed).ok).toBe(true)
    expect(checkSlurmLogPath('/scratch/me/a.out', allowed).ok).toBe(true)
  })

  it('refuses paths outside both, including ones that climb out with ..', () => {
    expect(checkSlurmLogPath('/var/log/syslog', allowed)).toEqual({ ok: false, reason: 'outside' })
    expect(checkSlurmLogPath('/etc/shadow', allowed)).toEqual({ ok: false, reason: 'outside' })
    expect(checkSlurmLogPath('/home/me/../other/a.out', allowed)).toEqual({
      ok: false,
      reason: 'outside'
    })
    expect(checkSlurmLogPath('/home/meow/a.out', allowed).ok).toBe(false)
    expect(checkSlurmLogPath('/home/me', { home: null, folders: [] }).ok).toBe(false)
  })

  it('refuses what is not a plain absolute file path', () => {
    expect(checkSlurmLogPath('', allowed)).toEqual({ ok: false, reason: 'empty' })
    expect(checkSlurmLogPath('logs/a.out', allowed)).toEqual({ ok: false, reason: 'relative' })
    expect(checkSlurmLogPath('/home/me/slurm-%N.out', allowed)).toEqual({
      ok: false,
      reason: 'pattern'
    })
    expect(checkSlurmLogPath('/home/me/a.out\nrm -rf /', allowed)).toEqual({
      ok: false,
      reason: 'control'
    })
  })

  it('never treats / as a project folder', () => {
    expect(checkSlurmLogPath('/home/me/a.out', { home: null, folders: ['/'] }).ok).toBe(false)
  })
})

describe('buildSlurmLogTailCommand', () => {
  it('follows the last 200 lines and quotes anything the shell would read', () => {
    expect(buildSlurmLogTailCommand('/home/me/logs/a.out')).toBe(
      'tail -n 200 -f /home/me/logs/a.out'
    )
    expect(buildSlurmLogTailCommand("/home/me/my runs/it's.out")).toBe(
      "tail -n 200 -f '/home/me/my runs/it'\\''s.out'"
    )
  })
})
