import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeCommandPositionals, parseArgs, specPaths, validateCommandAndFlags } from '../args'
import { HANDLER_COMMAND_KEYS } from '../dispatch'
import { RuntimeClient, RuntimeClientError } from '../runtime-client'
import { RESEARCH_GPU_COMMAND_SPECS } from '../specs/research-gpu'
import { RESEARCH_GPU_FIT_HANDLERS } from './research-gpu-fit'

let stdout = ''
const priorExitCode = process.exitCode

beforeEach(() => {
  stdout = ''
  process.exitCode = undefined
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    stdout += String(chunk)
    return true
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  process.exitCode = priorExitCode
})

function run(argv: string[]) {
  const parsed = normalizeCommandPositionals(
    RESEARCH_GPU_COMMAND_SPECS,
    parseArgs(argv, RESEARCH_GPU_COMMAND_SPECS.flatMap(specPaths), RESEARCH_GPU_COMMAND_SPECS)
  )
  validateCommandAndFlags(RESEARCH_GPU_COMMAND_SPECS, parsed)
  return RESEARCH_GPU_FIT_HANDLERS['gpu fit']({
    flags: parsed.flags,
    // Why a real client that is never called: this command is local arithmetic, no runtime needed.
    client: new RuntimeClient('/tmp/aster-gpu-fit-cli-unused', 1000, null, null),
    cwd: '/work/paper',
    json: parsed.flags.has('json')
  })
}

describe('gpu fit command', () => {
  it('is routed to the handler without touching the runtime', async () => {
    expect(HANDLER_COMMAND_KEYS.has('gpu fit')).toBe(true)
    await run(['gpu', 'fit', '--model', 'llama-3.1-8b', '--vram', 'a100-80g'])
    expect(stdout).toMatch(/Serving llama-3.1-8b in bf16/)
    expect(stdout).toMatch(/: fits/)
    expect(process.exitCode).toBeUndefined()
  })

  it('prints the JSON result and exits 1 when the plan does not fit', async () => {
    await run([
      'gpu',
      'fit',
      '--mode',
      'train',
      '--model',
      'llama-3.1-8b',
      '--vram',
      '24',
      '--json'
    ])
    const result = JSON.parse(stdout)
    expect(result).toMatchObject({
      ok: true,
      schema: 'aster_gpu_fit/v1',
      mode: 'train',
      verdict: 'oom_likely',
      fits: false
    })
    expect(result.perGpuGiB.total).toBeGreaterThan(24)
    expect(process.exitCode).toBe(1)
  })

  it('takes a custom shape and a GPU count', async () => {
    await run([
      'gpu',
      'fit',
      '--params-b',
      '8',
      '--layers',
      '32',
      '--heads',
      '32',
      '--kv-heads',
      '8',
      '--head-dim',
      '128',
      '--vram',
      '80',
      '--gpus',
      '2',
      '--seq',
      '8192',
      '--batch',
      '8',
      '--json'
    ])
    const result = JSON.parse(stdout)
    expect(result.perGpuGiB.weights).toBeCloseTo(7.451, 3)
    expect(result.perGpuGiB.kvCache).toBeCloseTo(4, 3)
  })

  it('refuses a bad input with an argument error', async () => {
    await expect(run(['gpu', 'fit', '--model', 'nope', '--vram', '80'])).rejects.toBeInstanceOf(
      RuntimeClientError
    )
    await expect(run(['gpu', 'fit', '--vram', '80', '--params-b', '7'])).rejects.toThrow(
      /required without --model/
    )
    await expect(
      run(['gpu', 'fit', '--model', 'gpt2', '--vram', '80', '--mode', 'sideways'])
    ).rejects.toThrow(/--mode must be/)
  })
})
