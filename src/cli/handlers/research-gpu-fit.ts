import type { CommandHandler, HandlerContext } from '../dispatch'
import { getOptionalNumberFlag, getOptionalStringFlag } from '../flags'
import { RuntimeClientError } from '../runtime-client'
import { writeStdoutLine } from '../stdout-line'

type Flags = HandlerContext['flags']

/** The flags as the harness module's request, each left out when absent so a preset can fill it. */
export function gpuFitRequestFromFlags(flags: Flags) {
  const text = (name: string) => getOptionalStringFlag(flags, name)
  const number = (name: string) => getOptionalNumberFlag(flags, name)
  const mode = text('mode')
  if (mode !== undefined && mode !== 'inference' && mode !== 'train') {
    throw new RuntimeClientError('invalid_argument', '--mode must be inference or train.')
  }
  const vram = text('vram')
  const request = {
    mode,
    model: text('model'),
    paramsB: number('params-b'),
    layers: number('layers'),
    heads: number('heads'),
    kvHeads: number('kv-heads'),
    headDim: number('head-dim'),
    hidden: number('hidden'),
    vocab: number('vocab'),
    dtype: text('dtype'),
    kvDtype: text('kv-dtype'),
    batch: number('batch'),
    seq: number('seq'),
    vram: vram !== undefined && Number.isFinite(Number(vram)) ? Number(vram) : vram,
    gpus: number('gpus'),
    utilization: number('utilization'),
    overheadGiB: number('overhead-gib'),
    checkpointing: text('checkpointing'),
    optimizer: text('optimizer'),
    shard: text('shard'),
    trainableFraction: number('trainable-fraction')
  }
  return Object.fromEntries(Object.entries(request).filter(([, value]) => value !== undefined))
}

export const RESEARCH_GPU_FIT_HANDLERS: Record<string, CommandHandler> = {
  'gpu fit': async ({ flags, json }) => {
    const { GpuFitInputError, calculateGpuFit, describeGpuFit } =
      await import('../../research-harness/research-gpu-fit.mjs')
    const request = gpuFitRequestFromFlags(flags)
    let result
    try {
      result = calculateGpuFit(request)
    } catch (error) {
      if (error instanceof GpuFitInputError) {
        throw new RuntimeClientError('invalid_argument', error.message)
      }
      throw error
    }
    writeStdoutLine(
      json ? JSON.stringify({ ok: true, ...result }, null, 2) : describeGpuFit(result)
    )
    if (!result.fits) {
      process.exitCode = 1
    }
  }
}
