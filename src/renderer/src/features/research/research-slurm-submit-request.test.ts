import { describe, expect, it } from 'vitest'
import { DEFAULT_PARTITION, draftRequest, type Fields } from './research-slurm-submit-request'

const FIELDS: Fields = {
  workDir: '/home/me/denoisers',
  runKind: 'script',
  scriptPath: 'scripts/train.sbatch',
  command: '',
  jobName: '',
  partition: DEFAULT_PARTITION,
  gpus: '2',
  cpusPerTask: '8',
  memory: '64G',
  timeLimit: '1-00:00:00'
}

describe('draftRequest', () => {
  it('builds the request from valid fields and leaves the cluster-default partition out', () => {
    const { request, problem } = draftRequest(FIELDS)
    expect(problem).toBeNull()
    expect(request).toMatchObject({
      workDir: '/home/me/denoisers',
      run: { kind: 'script', scriptPath: 'scripts/train.sbatch' },
      gpus: 2,
      cpusPerTask: 8,
      memory: '64G'
    })
    expect(request?.partition).toBeUndefined()
  })

  it('says in words what is missing, in the order the dialog asks for it', () => {
    expect(draftRequest({ ...FIELDS, workDir: ' ' }).problem).toBe(
      'Enter the working directory on the host.'
    )
    expect(draftRequest({ ...FIELDS, scriptPath: '' }).problem).toBe('Enter the batch script path.')
    expect(draftRequest({ ...FIELDS, runKind: 'command', command: '' }).problem).toBe(
      'Enter a command.'
    )
    expect(draftRequest({ ...FIELDS, gpus: 'two' }).problem).toBe('GPUs must be a whole number.')
    expect(draftRequest({ ...FIELDS, cpusPerTask: '1.5' }).problem).toBe(
      'CPUs must be a whole number.'
    )
  })
})
